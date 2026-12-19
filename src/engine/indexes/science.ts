import { Parser } from 'htmlparser2'
import { isPaperAllowed, type ScholarPaper } from '../scholar'
import { getJson } from './request'
import type { PaperIndex, IndexOptions } from './types'

type Item = Record<string, any>
const rows = (list: unknown): Item[] =>
  Array.isArray(list) ? list.filter(x => x && typeof x === 'object') : []

function clean(value: unknown): string {
  if (typeof value !== 'string') return ''
  let text = ''
  new Parser({ ontext(s) { text += s } }).end(value.slice(0, 24000))
  return text.replace(/\s+/g, ' ').trim()
}
const authors = (list: unknown): string[] =>
  Array.isArray(list) ? list.slice(0, 150).map(clean).filter(Boolean) : []
const name = (s: string): string => s.replace(/^([^,]+), (.+)$/, '$2 $1')
const canonical = (id: unknown): string | undefined => {
  const value = clean(id).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
  return /^10\.\d{4,9}\/[^\s<>"{}\\]{1,200}$/.test(value) ? value : undefined
}
const words = (s: string): string[] => (s.match(/[\p{L}\p{N}]+/gu) ?? []).map(x => x.toLowerCase()).slice(0, 18)
const request = (base: string, params: Record<string, string>, signal: AbortSignal) =>
  getJson(base + '?' + new URLSearchParams(params), signal)
const date = (value: unknown) => {
  const publicationDate = String(value ?? '').match(/^\d{4}(?:-\d{2}(?:-\d{2})?)?/)?.[0]
  return { publicationDate, year: Number(publicationDate?.slice(0, 4)) || null }
}
type Result = Omit<ScholarPaper, 'citationCount'> & { citationCount?: number }
function papers(list: unknown, options: IndexOptions, map: (r: Item) => Result | undefined): ScholarPaper[] {
  const results: ScholarPaper[] = []
  for (const row of rows(list)) {
    const p = map(row)
    if (!p?.title || !p.year || (options.openAccessOnly && !p.openAccess) ||
      (options.fromYear && p.year < options.fromYear) || !isPaperAllowed(p, options.cutoff)) continue
    results.push({ citationCount: 0, ...p })
    if (results.length >= options.limit) break
  }
  return results
}

const plos: PaperIndex = {
  id: 'plos', name: 'PLOS',
  async search(query, options) {
    const terms = words(query).join(' AND ')
    if (!terms) return []
    const response = await request('https://api.plos.org/search', {
      wt: 'json', rows: String(options.limit), fq: 'doc_type:full',
      q: '(title:(' + terms + ') OR abstract:(' + terms + '))',
      fl: 'id,title_display,abstract,publication_date,author_display,journal,article_type'
    }, options.signal)
    return papers(response?.response?.docs, options, r => {
      const doi = canonical(r.id)
      if (!doi || /retraction|correction/i.test(r.article_type)) return
      const journal = clean(r.journal)
      return { source: 'plos', title: clean(r.title_display), authors: authors(r.author_display), journal, venue: journal,
        abstract: clean(Array.isArray(r.abstract) ? r.abstract[0] : r.abstract), ...date(r.publication_date),
        doi, openAccess: true, landingUrls: ['https://doi.org/' + doi] }
    })
  }
}

const doaj: PaperIndex = {
  id: 'doaj', name: 'DOAJ',
  async search(query, options) {
    const terms = words(query).join(' AND ')
    if (!terms) return []
    const data = await request('https://doaj.org/api/search/articles/' + encodeURIComponent(terms),
      {pageSize: String(options.limit)}, options.signal)
    return papers(data?.results, options, ({bibjson: r}) => {
      if (!r?.title) return
      const links = rows(r.link).filter(l => l.type === 'fulltext' && /^https?:\/\//i.test(l.url))
      const journal = clean(r.journal?.title)
      const link = (l: Item) => String(l.url).replace(/^http:/i, 'https:')
      return { source: 'doaj', title: clean(r.title), authors: authors(rows(r.author).map(a => a.name)),
        abstract: clean(r.abstract), venue: journal, journal, volume: clean(r.journal?.volume),
        ...date(r.year + '-' + String(r.month || '').padStart(2, '0').replace(/^00$/, '')),
        doi: canonical(rows(r.identifier).find(i => i.type === 'doi')?.id), openAccess: true,
        pdfUrls: links.filter(l => l.content_type === 'application/pdf').map(link), landingUrls: links.map(link) }
    })
  }
}

const osti: PaperIndex = {
  id: 'osti', name: 'OSTI.GOV',
  async search(query, options) {
    if (!words(query).length) return []
    const data = await request('https://www.osti.gov/api/v1/records', {
      title: words(query).join(' '), rows: String(options.limit), product_type: 'Journal Article', sort: 'relevance'
    }, options.signal)
    return papers(data, options, r => {
      const journal = clean(r.journal_name)
      const pdfUrls = rows(r.links).filter(l => l.rel === 'fulltext' && /^https:\/\/www\.osti\.gov\/servlets\/purl\/\d+$/i.test(l.href))
        .map(l => l.href)
      return { source: 'osti', title: clean(r.title), authors: authors(r.authors).map(s => name(s.split(/ \[| \(ORCID:/)[0])),
        abstract: clean(r.description), ...date(r.publication_date), venue: journal, journal,
        doi: canonical(r.doi), volume: clean(r.journal_volume), openAccess: !!pdfUrls.length, pdfUrls }
    })
  }
}

const inspire: PaperIndex = {
  id: 'inspire', name: 'INSPIRE HEP',
  async search(query, options) {
    if (!words(query).length) return []
    const data = await request('https://inspirehep.net/api/literature', {
      q: words(query).join(' '), size: String(Math.min(options.limit, 12)),
      fields: 'titles,abstracts,authors.full_name,publication_info,dois,arxiv_eprints,documents.fulltext,documents.url,earliest_date,citation_count'
    }, options.signal)
    return papers(data?.hits?.hits, options, ({metadata: r}) => {
      if (!r?.titles?.[0]) return
      const journal = clean(r.publication_info?.[0]?.journal_title)
      const arxivId = clean(r.arxiv_eprints?.[0]?.value).match(/^(?:[\w.-]+\/)?\d{4}(?:\.\d{4,5}|\d{3})(?:v\d+)?$/)?.[0]
      const pdfUrls = rows(r.documents).filter(d => d.fulltext === true && /^https:\/\/inspirehep\.net\/files\/[a-f0-9]+$/i.test(d.url))
        .map(d => d.url)
      if (arxivId) pdfUrls.push('https://arxiv.org/pdf/' + arxivId)
      return { source: 'inspire', title: clean(r.titles[0].title), authors: authors(rows(r.authors).map(a => a.full_name)).map(name),
        abstract: clean(r.abstracts?.[0]?.value), ...date(r.earliest_date ?? r.publication_info?.[0]?.year),
        venue: journal || 'INSPIRE HEP', journal: journal || undefined, doi: canonical(r.dois?.[0]?.value),
        citationCount: Number(r.citation_count) || 0, openAccess: !!pdfUrls.length, pdfUrls, arxivId }
    })
  }
}

const nasa: PaperIndex = {
  id: 'nasa', name: 'NASA NTRS',
  async search(query, options) {
    if (!words(query).length) return []
    const origin = 'https://ntrs.nasa.gov'
    const data = await request(origin + '/api/citations/search', {
      q: words(query).join(' '), 'page.size': String(options.limit)
    }, options.signal)
    return papers(data?.results, options, r => {
      if (r.distribution !== 'PUBLIC' || !/^\d+$/.test(r.id) || r.status !== 'CURATED') return
      const publication = rows(r.publications).find(p => p.publicationDate)
      const pdfUrls = r.downloadsAvailable && !r.onlyAbstract ? rows(r.downloads)
        .filter(d => d.draft === false && d.type === 'STI' && d.mimetype === 'application/pdf' &&
          typeof d.links?.pdf === 'string' && d.links.pdf.startsWith('/api/citations/' + r.id + '/downloads/') &&
          /^[\w.-]+\.pdf$/i.test(d.links.pdf.split('/downloads/')[1]))
        .map(d => origin + d.links.pdf) : []
      return { source: 'nasa', title: clean(r.title), authors: authors(rows(r.authorAffiliations).map(a => a.meta?.author?.name)).map(name),
        abstract: clean(r.abstract), ...date(publication?.publicationDate), venue: clean(publication?.publicationName) || 'NASA NTRS',
        doi: canonical(publication?.doi), openAccess: !!pdfUrls.length, pdfUrls }
    })
  }
}

export const scienceIndexes: PaperIndex[] = [doaj, plos, osti, inspire, nasa]
