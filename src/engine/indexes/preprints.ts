import { DomUtils, parseDocument } from 'htmlparser2'
import { pdfUrl } from '../pdf'
import { isPaperAllowed, type ScholarPaper } from '../scholar'
import type { PaperIndex, IndexOptions } from './types'
import { getJson, getText } from './request'

const clean = (value: unknown): string => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
const first = (value: unknown): string => clean(Array.isArray(value) ? value[0] : value)
const names = (value: unknown): string[] => Array.isArray(value) ? value.map(clean).filter(Boolean) : []
const keywords = (query: string): string[] => query.match(/[\p{L}\p{N}]+(?:[-.][\p{L}\p{N}]+)*/gu)?.slice(0, 16) ?? []
const doi = (value: unknown): string | undefined => first(value).replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '')
  .match(/^10\.\d{4,9}\/[^\s<>"{}]+$/i)?.[0]
const arxivId = (value: string): string | undefined =>
  value.match(/^(?:\d{4}\.\d{4,5}|[a-z][a-z.-]+\/\d{7})(?:v[1-9]\d*)?$/i)?.[0]

function validDate(value: string): string | undefined {
  const date = value.match(/^\d{4}(?:-\d{2}(?:-\d{2})?)?(?=T|$)/)?.[0]
  if (!date) return
  const parsed = new Date(date)
  if (Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date)) return date
}

function collect(rows: unknown, options: IndexOptions, parse: (row: any) => ScholarPaper | undefined): ScholarPaper[] {
  options.signal.throwIfAborted()
  if (!Array.isArray(rows)) throw new Error('Unexpected search response')
  const papers: ScholarPaper[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    if (papers.length >= options.limit) break
    const paper = row && parse(row)
    if (!paper?.title || !paper.year || (options.fromYear && paper.year < options.fromYear) ||
      !isPaperAllowed(paper, options.cutoff) || (options.openAccessOnly && !paper.openAccess)) continue
    const key = (paper.doi ?? paper.arxivId ?? paper.title).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    papers.push(paper)
  }
  return papers
}

// arXiv publishes Atom, including explicit related PDF links and versioned IDs.
const arxiv: PaperIndex = {
  id: 'arxiv', name: 'arXiv',
  async search(query, options) {
    const terms = keywords(query).map(word => 'all:"' + word + '"')
    if (!terms.length || options.limit < 1) return []
    if (options.cutoff && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(options.cutoff)) {
      const [year, month] = options.cutoff.split('-').map(Number)
      const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10).replace(/-/g, '')
      terms.push('submittedDate:[' + (options.fromYear ?? 1991) + '01010000 TO ' + last + '2359]')
    }
    const params = new URLSearchParams({
      search_query: terms.join(' AND '), max_results: String(options.limit), sortBy: 'relevance'
    })
    const xml = await getText('https://export.arxiv.org/api/query?' + params, options.signal)
    const feed = DomUtils.getElementsByTagName('feed', parseDocument(xml, { xmlMode: true }).children, false)[0]
    if (!feed) throw new Error('Unexpected arXiv feed')
    const entries = DomUtils.getElementsByTagName('entry', feed.children, false)
    type Entry = typeof entries[number]
    const field = (e: Entry, name: string) =>
      clean(DomUtils.textContent(DomUtils.getElementsByTagName(name, e.children, false, 1)))
    return collect(entries, options, (entry: Entry) => {
      const uri = field(entry, 'id')
      if (/^https?:\/\/arxiv\.org\/api\/errors/i.test(uri)) throw new Error('arXiv rejected the query')
      const id = arxivId(uri.match(/^https?:\/\/arxiv\.org\/abs\/(.+)$/i)?.[1] ?? '')
      const publicationDate = validDate(field(entry, 'published'))
      if (!id || !publicationDate || /\bwithdrawn\b/i.test(field(entry, 'arxiv:comment'))) return
      const pdfUrls = DomUtils.getElementsByTagName('link', entry.children, false)
        .filter(link => link.attribs.type === 'application/pdf' || link.attribs.title === 'pdf')
        .map(link => clean(link.attribs.href).replace(/^http:/, 'https:'))
        .filter(link => link === 'https://arxiv.org/pdf/' + id || link === 'https://arxiv.org/pdf/' + id + '.pdf')
      return {
        source: 'arxiv', arxivId: id, title: field(entry, 'title'), abstract: field(entry, 'summary'),
        authors: DomUtils.getElementsByTagName('author', entry.children, false).map(a => field(a, 'name')).filter(Boolean),
        venue: 'arXiv', journal: field(entry, 'arxiv:journal_ref') || undefined, doi: doi(field(entry, 'arxiv:doi')),
        year: Number(publicationDate.slice(0, 4)), publicationDate, citationCount: 0, openAccess: true,
        pdfUrls, landingUrls: [uri.replace(/^http:/, 'https:')]
      }
    })
  }
}

const openReview: PaperIndex = {
  id: 'openreview', name: 'OpenReview',
  async search(query, options) {
    if (!query.trim() || options.limit < 1) return []
    const params = new URLSearchParams({
      term: query, source: 'forum', content: 'title', limit: String(Math.min(options.limit * 2, 100))
    })
    const result = await getJson('https://api2.openreview.net/notes/search?' + params, options.signal)
    return collect(result?.notes, options, note => {
      const id = clean(note.id)
      if (!/^[\w-]+$/.test(id) || note.forum !== id || note.replyto || note.ddate ||
        !names(note.readers).includes('everyone')) return
      // Field-level visibility can be narrower than the note's own readers.
      const value = (name: string): unknown => {
        const field = note.content?.[name]
        if (field?.readers && !names(field.readers).includes('everyone')) return
        return field?.value
      }
      const venue = clean(value('venue'))
      const invitations = names(note.invitations)
      if (/withdraw|reject|retract/i.test([venue, clean(value('venueid')), ...invitations].join(' '))) return
      const submission = invitations.some(i => /\/-\/(?:Blind_)?Submission$/i.test(i))
      const published = typeof note.pdate === 'number' && note.pdate > 0
      if (!published && !submission) return
      const stamp = published ? note.pdate : note.odate ?? note.cdate
      if (typeof stamp !== 'number' || stamp <= 0 || !Number.isFinite(new Date(stamp).getTime())) return
      // DBLP imports can use January 1 as a placeholder for an entire year.
      const publicationDate = new Date(stamp).toISOString().slice(0, invitations.includes('DBLP.org/-/Record') ? 4 : 10)
      const attachment = clean(value('pdf'))
      const pdfUrls: string[] = []
      // The documented PDF endpoint resolves public attachments by note ID. DBLP also
      // supplies external publisher URLs, which do not by themselves establish open access.
      if (/^\/pdf\/[a-f0-9]{32,64}\.pdf$/i.test(attachment)) pdfUrls.push('https://api2.openreview.net/pdf?id=' + id)
      const preprint = arxivId(attachment.match(/^https?:\/\/arxiv\.org\/pdf\/(.+?)(?:\.pdf)?$/i)?.[1] ?? '')
      if (preprint) pdfUrls.push(attachment.replace(/^http:/, 'https:'))
      return {
        source: 'openreview', title: clean(value('title')), abstract: clean(value('abstract')),
        authors: names(value('authors')), venue: venue || (published ? 'OpenReview' : 'OpenReview submission'),
        year: Number(publicationDate.slice(0, 4)), publicationDate, citationCount: 0, doi: doi(value('doi')) ?? doi(value('html')),
        openAccess: pdfUrls.length > 0, pdfUrls, arxivId: preprint,
        landingUrls: ['https://openreview.net/forum?id=' + id]
      }
    })
  }
}

function halUrl(value: unknown, id: string, document: boolean): string | undefined {
  const url = first(value).replace(/^http:/, 'https:')
  const path = url.match(/^https:\/\/(?:[\w-]+\.)*(?:hal\.science|archives-ouvertes\.fr)\/([\w-]+)(\/document)?$/i)
  if (path && !!path[2] === document && path[1].replace(/v\d+$/, '') === id) return url
}

const hal: PaperIndex = {
  id: 'hal', name: 'HAL',
  async search(query, options) {
    const terms = keywords(query)
    if (!terms.length || options.limit < 1) return []
    const params = new URLSearchParams({
      q: terms.join(' '), 'q.op': 'AND', rows: String(options.limit), wt: 'json',
      fl: 'halId_s,uri_s,title_s,abstract_s,authFullName_s,doiId_s,arxivId_s,publicationDate_s,publicationDateY_i,producedDate_s,journalTitle_s,conferenceTitle_s,fileMain_s,openAccess_bool'
    })
    if (options.openAccessOnly) params.append('fq', 'openAccess_bool:true')
    if (options.fromYear || options.cutoff) params.append('fq', 'publicationDateY_i:[' +
      (options.fromYear ?? '*') + ' TO ' + (options.cutoff?.slice(0, 4) ?? '*') + ']')
    const data = await getJson('https://api.archives-ouvertes.fr/search/?' + params, options.signal)
    return collect(data?.response?.docs, options, row => {
      const id = clean(row.halId_s)
      const publicationDate = validDate(first(row.publicationDate_s)) ?? validDate(first(row.producedDate_s)) ??
        validDate(String(row.publicationDateY_i ?? ''))
      if (!id || !publicationDate) return
      const openAccess = row.openAccess_bool === true
      const pdf = openAccess && halUrl(row.fileMain_s, id, true)
      const landing = openAccess && halUrl(row.uri_s, id, false)
      const journal = first(row.journalTitle_s) || undefined
      return {
        source: 'hal', title: first(row.title_s), abstract: first(row.abstract_s), authors: names(row.authFullName_s),
        venue: journal || first(row.conferenceTitle_s) || 'HAL', journal, doi: doi(row.doiId_s),
        arxivId: arxivId(first(row.arxivId_s)), publicationDate, year: Number(publicationDate.slice(0, 4)),
        citationCount: 0, openAccess, pdfUrls: pdf ? [pdf] : [], landingUrls: landing ? [landing] : []
      }
    })
  }
}

const dblp: PaperIndex = {
  id: 'dblp', name: 'dblp',
  async search(query, options) {
    if (!query.trim() || options.limit < 1) return []
    const params = new URLSearchParams({ q: query, h: String(Math.min(100, options.limit * 2)), format: 'json' })
    const data = await getJson('https://api.dblp.org/v1/search/publ/api?' + params, options.signal)
    const hits = data?.result?.hits
    if (Number(hits?.['@total']) === 0) return []
    return collect(hits?.hit, options, hit => {
      const info = hit?.info
      const publicationDate = validDate(String(info?.year ?? ''))
      if (!info || !publicationDate) return
      const openAccess = info.access === 'open'
      const identifier = doi(info.doi) ?? doi(info.ee)
      const preprint = arxivId(identifier?.match(/^10\.48550\/arxiv\.(.+)$/i)?.[1] ?? '')
      const byline = info.authors?.author
      const authors = (Array.isArray(byline) ? byline : [byline])
        .map(author => clean(author?.text ?? author).replace(/ \d{4}$/, '')).filter(Boolean)
      const landingUrls: string[] = []
      if (openAccess) {
        for (const url of Array.isArray(info.ee) ? info.ee : [info.ee]) {
          try { landingUrls.push(pdfUrl(clean(url).replace(/^http:/i, 'https:')).href) } catch { /* Skip unusable edition links. */ }
        }
      }
      return {
        source: 'dblp', title: clean(info.title), authors, venue: clean(info.venue), year: Number(publicationDate.slice(0, 4)),
        publicationDate, doi: identifier, arxivId: preprint, pages: clean(info.pages), volume: clean(info.volume),
        abstract: '', citationCount: 0, openAccess, landingUrls,
        pdfUrls: openAccess && preprint ? ['https://arxiv.org/pdf/' + preprint] : []
      }
    })
  }
}

export const preprintIndexes: PaperIndex[] = [arxiv, openReview, hal, dblp]
