import { Parser } from 'htmlparser2'
import { appendPaper, canonicalDoi, isPaperAllowed, pmcId, type ScholarPaper } from '../scholar'
import type { IndexOptions, PaperIndex } from './types'
import { getJson } from './request'

// These APIs return a mix of strings, HTML, JATS and OpenAIRE XML-to-JSON nodes.
const list = (value: unknown): any[] => (Array.isArray(value) ? value : [value]).filter(v => v != null)
const raw = (value: any): string => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
const value = (node: any): string => raw(node?.$ ?? node)
const count = (v: unknown): number => Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : 0

function plain(node: unknown): string {
  let text = ''
  const parser = new Parser({
    ontext: s => { text += s },
    onclosetag: tag => { if (/^(?:jats:)?(?:p|title|br|sec|div|li|abstract)$/.test(tag)) text += ' ' }
  })
  parser.end(value(node))
  return text.replace(/\s+/g, ' ').trim()
}

function identifier(input: unknown): string | undefined {
  return canonicalDoi(value(input))
}

function dates(input: string): Pick<ScholarPaper, 'year' | 'publicationDate'> {
  const publicationDate = input.match(/^\d{4}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?(?=T|$)/)?.[0]
  return { year: publicationDate ? Number(publicationDate.slice(0, 4)) : null, publicationDate }
}

function until(cutoff?: string): string {
  if (!cutoff) return ''
  const [y,m = 12,d] = cutoff.split('-').map(Number)
  return new Date(Date.UTC(y, d ? m - 1 : m, d || 0)).toISOString().slice(0,10)
}

function select(papers: ScholarPaper[], opts: IndexOptions): ScholarPaper[] {
  const records: ScholarPaper[] = []
  for (const p of papers) {
    if (!p.title || !p.year || (opts.fromYear && p.year < opts.fromYear) || !isPaperAllowed(p, opts.cutoff)) continue
    if (opts.openAccessOnly && !p.openAccess) continue
    appendPaper(records, p, opts.limit)
  }
  return records
}

const creativeCommons = /^https?:\/\/creativecommons\.org\/(?:licenses\/by(?:-nc)?(?:-sa|-nd)?|publicdomain\/(?:zero|mark))\/\d/i
const directPdf = (url: string): boolean => /(?:\.pdf|\/pdf)\/?$/i.test(url.split(/[?#]/, 1)[0])
function links(values: unknown[]): string[] {
  const urls = new Set<string>()
  for (const item of values) {
    const url = value(item).replace(/^http:/i, 'https:')
    if (!/^https:\/\/[^/\s@?#]+(?:[/?#]|$)/i.test(url)) continue
    try {
      const parsed = new URL(url)
      if (parsed.hostname && !parsed.port && !parsed.username && !parsed.password) urls.add(parsed.href)
    } catch { /* Malformed repository metadata. */ }
  }
  return Array.from(urls).slice(0, 6)
}

async function crossref(query: string, options: IndexOptions): Promise<ScholarPaper[]> {
  const filters = ['type:journal-article', 'type:proceedings-article', 'type:posted-content', 'has-abstract:true']
  if (options.fromYear) filters.push('from-pub-date:' + options.fromYear + '-01-01')
  if (options.cutoff) filters.push('until-pub-date:' + until(options.cutoff))
  const params = new URLSearchParams({
    'query.bibliographic': query, rows: String(Math.min(100, options.limit * 2)), filter: filters.join(','),
    select: 'DOI,title,abstract,author,type,published,container-title,is-referenced-by-count,link,license,volume,page'
  })
  const response = await getJson('https://api.crossref.org/works?' + params, options.signal)
  if (!Array.isArray(response?.message?.items)) throw new Error('Unexpected Crossref response')
  return select(list(response.message.items).map((r): ScholarPaper => {
    const parts = r.published?.['date-parts']?.[0]
    const date = Array.isArray(parts) ? parts.map(n => raw(n).padStart(2, '0')).join('-') : ''
    // Crossref also lists links for subscription-only text mining. A link alone never grants access.
    const open = list(r.license).filter(l => creativeCommons.test(raw(l.URL)) && l['content-version'] !== 'tdm' &&
      (!l.start?.['date-time'] || Date.parse(l.start['date-time']) <= Date.now()))
    const pdfUrls = links(list(r.link).filter(l =>
      (l['content-type'] === 'application/pdf' || directPdf(raw(l.URL))) &&
      open.some(lic => !lic['content-version'] || lic['content-version'] === l['content-version'])).map(l => l.URL))
    return {
      source: 'crossref', title: plain(list(r.title)[0]), abstract: plain(r.abstract), doi: identifier(r.DOI),
      journal: r.type === 'journal-article' ? plain(list(r['container-title'])[0]) : undefined,
      conference: r.type === 'proceedings-article', venue: plain(list(r['container-title'])[0]), ...dates(date), volume: raw(r.volume), pages: raw(r.page),
      authors: list(r.author).map(a => [plain(a.given), plain(a.family)].filter(Boolean).join(' ') || plain(a.name)).filter(Boolean),
      openAccess: !!open.length, pdfUrls, citationCount: count(r['is-referenced-by-count'])
    }
  }), options)
}

const paperTypes = ['JournalArticle', 'Preprint', 'ConferencePaper']
async function datacite(query: string, options: IndexOptions): Promise<ScholarPaper[]> {
  // Quote each operand so arbitrary user search syntax cannot change the type/date filters.
  const words = query.match(/[\p{L}\p{N}]+/gu)
  if (!words?.length) return []
  // Prefer matches in titles, with descriptions covering more specific questions.
  const terms = '(' + words.map(word => '"' + word + '"').join(' AND ') + ')'
  const clauses = ['(titles.title:' + terms + '^4 OR descriptions.description:' + terms + ')',
    'types.resourceTypeGeneral:(' + paperTypes.join(' OR ') + ')']
  if (options.fromYear || options.cutoff) clauses.push('publicationYear:[' + (options.fromYear ?? '*') + ' TO ' + (options.cutoff?.slice(0,4) ?? '*') + ']')
  // Avoid large relation and funding records. The API filters by year, select() checks the exact cutoff.
  const params = new URLSearchParams({
    query: clauses.join(' AND '), sort: 'relevance', 'page[size]': String(Math.min(100, options.limit)),
    'fields[dois]': 'doi,titles,creators,descriptions,types,publicationYear,dates,rightsList,identifiers,url,contentUrl,container,publisher,citationCount'
  })
  const response = await getJson('https://api.datacite.org/dois?' + params, options.signal)
  if (!Array.isArray(response?.data)) throw new Error('Unexpected DataCite response')
  const rows = list(response.data).filter(r => paperTypes.includes(r.attributes?.types?.resourceTypeGeneral))
  return select(rows.map(({ attributes: a, id }): ScholarPaper => {
    const rights = list(a.rightsList)
    const openAccess = rights.some(r => {
      const uri = raw(r.rightsUri)
      return creativeCommons.test(uri) || /^(?:info:eu-repo\/semantics\/openAccess|https?:\/\/purl.org\/coar\/access_right\/c_abf2|https?:\/\/arxiv\.org\/licenses\/nonexclusive-distrib\/1\.0)\/?$/i.test(uri)
        || /^open access$/i.test(raw(r.rights))
    })
    const available = list(a.dates).filter(d => ['Issued', 'Available'].includes(d.dateType))
      .map(d => raw(d.date)).filter(d => d.startsWith(raw(a.publicationYear)) && dates(d).year)
    const issued = available.find(d => d.length > 4) || available[0] || raw(a.publicationYear)
    const urls = openAccess ? links([...list(a.contentUrl), a.url]) : []
    const arxiv = raw(list(a.identifiers).find(i => /^arxiv$/i.test(i.identifierType))?.identifier)
    return {
      source: 'datacite', title: plain(list(a.titles).find(t => !t.titleType)?.title ?? a.titles?.[0]?.title),
      journal: a.types.resourceTypeGeneral === 'JournalArticle' ? plain(a.container?.title) : undefined,
      conference: a.types.resourceTypeGeneral === 'ConferencePaper', doi: identifier(a.doi || id), ...dates(issued), venue: plain(a.container?.title) || plain(a.publisher?.name ?? a.publisher),
      authors: list(a.creators).map(c => [plain(c.givenName), plain(c.familyName)].filter(Boolean).join(' ') || plain(c.name)).filter(Boolean),
      abstract: plain(list(a.descriptions).find(d => d.descriptionType === 'Abstract')?.description),
      citationCount: count(a.citationCount), openAccess, pdfUrls: urls.filter(directPdf), landingUrls: urls.filter(u => !directPdf(u)),
      arxivId: /^\d{4}\.\d{4,5}(?:v\d+)?$/.test(arxiv) ? arxiv : undefined
    }
  }), options)
}

async function openaire(query: string, options: IndexOptions): Promise<ScholarPaper[]> {
  const params = new URLSearchParams({ keywords: query, format: 'json', size: String(Math.min(100, options.limit * 2)) })
  if (options.fromYear) params.set('fromDateAccepted', options.fromYear + '-01-01')
  if (options.cutoff) params.set('toDateAccepted', until(options.cutoff))
  if (options.openAccessOnly) params.set('OA', 'true')
  const body = await getJson('https://api.openaire.eu/search/publications?' + params, options.signal)
  if (!body?.response || (!body.response.results && Number(body.response.header?.total?.$) !== 0)) throw new Error('Unexpected OpenAIRE response')
  const rows = list(body.response.results?.result).map(r => r.metadata?.['oaf:entity']?.['oaf:result']).filter(Boolean)
  return select(rows.map((r): ScholarPaper => {
    const titles = list(r.title)
    const journal = list(r.journal)[0]
    const copies = list(r.children?.instance)
    const doiOf = (node: any) => [...list(node.pid), ...list(node.alternateidentifier)]
      .filter(p => raw(p['@classid']).toLowerCase() === 'doi').map(identifier).find(Boolean)
    const doi = doiOf(r) || copies.map(doiOf).find(Boolean)
    const instances = copies.filter(i => !doiOf(i) || doiOf(i)?.toLowerCase() === doi?.toLowerCase())
    const ids = [...list(r.pid), ...instances.flatMap(i => [...list(i.pid), ...list(i.alternateidentifier)])]
    const find = (kind: string) => value(ids.find(p => raw(p['@classid']).toLowerCase() === kind))
    // Open and closed instances of the same record often coexist. Only follow explicitly open copies.
    const open = instances.filter(i => i.accessright?.['@classid'] === 'OPEN')
    const urls = links(open.flatMap(i => [...list(i.url), ...list(i.webresource).flatMap(w => list(w.url))]))
    const published = value(r.dateofacceptance) || value(instances.find(i => i.dateofacceptance)?.dateofacceptance)
    return {
      source: 'openaire', title: plain(titles.find(t => t['@classid'] === 'main title') ?? titles[0]),
      ...dates(published), doi, pmcid: pmcId(find('pmc') || find('pmcid')),
      authors: list(r.creator).map(c => [raw(c['@name']), raw(c['@surname'])].filter(Boolean).join(' ') || plain(c)).filter(Boolean),
      journal: plain(journal) || undefined, venue: plain(journal) || plain(r.publisher), volume: raw(journal?.['@vol']),
      pages: [raw(journal?.['@sp']), raw(journal?.['@ep'])].filter(Boolean).join('-'),
      abstract: list(r.description).map(plain).sort((a,b) => b.length - a.length)[0] || '',
      openAccess: !!open.length || r.bestaccessright?.['@classid'] === 'OPEN',
      pdfUrls: urls.filter(directPdf), landingUrls: urls.filter(u => !directPdf(u)),
      citationCount: count(list(r.measure).find(m => m['@id'] === 'citationCount')?.['@score'])
    }
  }), options)
}

export const globalIndexes: PaperIndex[] = [
  { id: 'crossref', name: 'Crossref', search: crossref },
  { id: 'datacite', name: 'DataCite', search: datacite },
  { id: 'openaire', name: 'OpenAIRE', search: openaire }
]
