import { DomUtils, parseDocument } from 'htmlparser2'
import { isPaperAllowed, type ScholarPaper } from '../scholar'
import { getJson, getText } from './request'
import type { IndexOptions, PaperIndex } from './types'

const text = (s: unknown): string => typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : ''
const list = (s: unknown): any[] => Array.isArray(s) ? s : []
const doi = (s: unknown): string | undefined => text(s).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').match(/^10\.\d{4,9}\/\S+$/i)?.[0]
const pmc = (s: unknown): string | undefined => text(s).toUpperCase().match(/^PMC[1-9]\d*$/)?.[0]
const size = (opts: IndexOptions): string => String(Math.max(1, Math.min(100, Math.floor(opts.limit))))
const retracted = (s: string): boolean => /^(retracted publication|retraction of publication|retraction notice)$/i.test(s)

function plain(s: unknown): string {
  const raw = text(s)
  if (!/[<&]/.test(raw)) return raw
  return text(DomUtils.textContent(parseDocument(raw.replace(/<\/?(?:p|br|h[1-6]|div)\b[^>]*>/gi, ' '))))
}

function publication(value: unknown): Pick<ScholarPaper, 'publicationDate' | 'year'> {
  // Some catalogs encode unknown months/days as 00. Preserve only the known precision.
  const parts = String(value ?? '').match(/^([12]\d{3})(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?/)
  return { publicationDate: parts?.[0], year: parts ? Number(parts[1]) : null }
}

function keep(rows: ScholarPaper[], opts: IndexOptions): ScholarPaper[] {
  return rows.filter(p => p.title && (!opts.fromYear || (p.year && p.year >= opts.fromYear)) &&
    isPaperAllowed(p, opts.cutoff) && (!opts.openAccessOnly || p.openAccess)).slice(0, opts.limit)
}

function dates(opts: IndexOptions): [string, string] {
  const [year, month = 12, day] = (opts.cutoff ?? '3000').split('-').map(Number)
  const end = day || new Date(Date.UTC(year, month, 0)).getUTCDate()
  return [(opts.fromYear ?? 1000) + '-01-01', [year, month, end].map(n => String(n).padStart(2, '0')).join('-')]
}

// Europe PMC REST search. CORE includes abstracts, publication dates and access hints.
// https://europepmc.org/RestfulWebService
// These are targeted searches of Europe PMC's preprint records. They share its request limits.
const preprintFilters = {
  biorxiv: 'SRC:PPR AND PUBLISHER:"bioRxiv"',
  medrxiv: 'SRC:PPR AND PUBLISHER:"medRxiv"',
  preprints: 'SRC:PPR NOT (PUBLISHER:"bioRxiv" OR PUBLISHER:"medRxiv")'
}
async function europePmc(query: string, opts: IndexOptions, server?: keyof typeof preprintFilters): Promise<ScholarPaper[]> {
  const [from, to] = dates(opts)
  let term = '(' + query + ')'
  if (server) term += ' AND (' + preprintFilters[server] + ')'
  if (opts.fromYear || opts.cutoff) term += ' AND FIRST_PDATE:[' + from + ' TO ' + to + ']'
  if (opts.openAccessOnly) term += ' AND OPEN_ACCESS:Y'
  const params = new URLSearchParams({ query: term, format: 'json', resultType: 'core', pageSize: size(opts) })
  const data = await getJson('https://www.ebi.ac.uk/europepmc/webservices/rest/search?' + params, opts.signal)
  if (!Array.isArray(data?.resultList?.result)) throw new Error('Europe PMC returned an unreadable result list.')
  const papers: ScholarPaper[] = []
  for (const r of data.resultList.result) {
    if (!r?.title || list(r.pubTypeList?.pubType).some(t => retracted(text(t)))) continue
    const publisher = text(r.bookOrReportDetails?.publisher)
    if (server) {
      if (r.source !== 'PPR') continue
      const name = publisher.toLowerCase()
      if (server === 'preprints' ? ['biorxiv', 'medrxiv'].includes(name) : name !== server) continue
    }
    const journal = text(r.journalInfo?.journal?.title) || text(r.journalTitle)
    const authors = list(r.authorList?.author).map(a =>
      (a?.lastName && text([a.firstName || a.initials, a.lastName].filter(Boolean).join(' '))) || text(a?.fullName) || text(a?.collectiveName)
    ).filter(Boolean)
    // A record can also advertise subscriber links. Respect the access flag on each link.
    const urls = list(r.fullTextUrlList?.fullTextUrl).filter(u =>
      ['OA', 'F'].includes(u?.availabilityCode) && /^https?:\/\//i.test(text(u.url)))
    const links = (pdf: boolean): string[] => [...new Set(urls.filter(u => (u.documentStyle === 'pdf') === pdf)
      .map(u => text(u.url).replace(/^http:/i, 'https:')))]
    papers.push({
      source: 'europepmc', title: plain(r.title), abstract: plain(r.abstractText),
      authors: authors.length ? authors : text(r.authorString).split(/,\s*/).filter(Boolean),
      venue: r.source === 'PPR' && publisher ? publisher : journal || publisher, journal: journal || undefined,
      volume: text(r.journalInfo?.volume) || undefined, pages: text(r.pageInfo) || undefined,
      ...publication(r.firstPublicationDate || r.pubYear), citationCount: Number(r.citedByCount) || 0,
      doi: doi(r.doi), pmcid: pmc(r.pmcid), pmid: text(r.pmid).match(/^\d+$/)?.[0],
      openAccess: r.isOpenAccess === 'Y',
      pdfUrls: links(true), landingUrls: links(false)
    })
  }
  return keep(papers, opts)
}

type Xml = ReturnType<typeof DomUtils.getElementsByTagName>[number]
const children = (el: Xml | undefined, name: string): Xml[] => el ? DomUtils.getElementsByTagName(name, el.children, false) : []
const child = (el: Xml | undefined, name: string): Xml | undefined => children(el, name)[0]
const content = (el: Xml | undefined): string => el ? text(DomUtils.textContent(el)) : ''
const field = (el: Xml | undefined, name: string): string => content(child(el, name))

function pubmedDate(el: Xml | undefined): ReturnType<typeof publication> {
  const year = field(el, 'Year') || field(el, 'MedlineDate').slice(0, 4)
  const raw = field(el, 'Month')
  const month = Number(raw) || 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(raw.slice(0, 3).toLowerCase()) + 1
  const day = Number(field(el, 'Day'))
  return publication([year, month, day].map(n => String(n).padStart(2, '0')).join('-'))
}

// ESearch first, then one EFetch for the batch. Query the documented OA subset explicitly.
// https://www.ncbi.nlm.nih.gov/sites/books/NBK25499/ and https://pmc.ncbi.nlm.nih.gov/tools/openftlist/
async function pubmed(query: string, opts: IndexOptions): Promise<ScholarPaper[]> {
  const base = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'
  const term = '(' + query + ')' + (opts.openAccessOnly ? ' AND pubmed pmc open access[filter]' : '')
  const params = new URLSearchParams({ db: 'pubmed', term, sort: 'relevance', retmode: 'json', retmax: size(opts) })
  if (opts.cutoff || opts.fromYear) {
    const [from, to] = dates(opts)
    params.set('datetype', 'pdat')
    params.set('mindate', from.replaceAll('-', '/'))
    params.set('maxdate', to.replaceAll('-', '/'))
  }
  const search = (await getJson(base + 'esearch.fcgi?' + params, opts.signal))?.esearchresult
  if (!Array.isArray(search?.idlist) || search.ERROR) throw new Error('PubMed could not run the search.')
  const ids = list(search.idlist).map(text).filter(id => /^\d+$/.test(id)).slice(0, opts.limit)
  if (!ids.length) return []
  opts.signal.throwIfAborted()
  const xml = await getText(base + 'efetch.fcgi?' + new URLSearchParams({ db: 'pubmed', id: ids.join(','), retmode: 'xml' }), opts.signal)
  const doc = parseDocument(xml, { xmlMode: true })
  const set = DomUtils.getElementsByTagName('PubmedArticleSet', doc.children, false)[0]
  if (!set || child(set, 'ERROR')) throw new Error('PubMed did not return article records.')
  const papers: ScholarPaper[] = []
  for (const item of children(set, 'PubmedArticle')) {
    const citation = child(item, 'MedlineCitation')
    const pmid = field(citation, 'PMID')
    const a = child(citation, 'Article')
    if (!a || !ids.includes(pmid) || children(child(a, 'PublicationTypeList'), 'PublicationType').some(t => retracted(content(t)))) continue
    const journal = child(a, 'Journal')
    const issue = child(journal, 'JournalIssue')
    const identifiers = children(child(child(item, 'PubmedData'), 'ArticleIdList'), 'ArticleId')
    const identifier = (type: string): string => content(identifiers.find(id => id.attribs.IdType === type))
    const pmcid = pmc(identifier('pmc'))
    const published = pubmedDate(children(a, 'ArticleDate').find(d => d.attribs.DateType === 'Electronic'))
    const authors = children(child(a, 'AuthorList'), 'Author').map(author => field(author, 'CollectiveName') ||
      [field(author, 'ForeName') || field(author, 'Initials'), field(author, 'LastName')].filter(Boolean).join(' ')).filter(Boolean)
    const abstract = children(child(a, 'Abstract'), 'AbstractText').map(section =>
      [text(section.attribs.Label), content(section)].filter(Boolean).join(': ')).join(' ')
    papers.push({
      source: 'pubmed', title: field(a, 'ArticleTitle'), abstract, authors, pmid, pmcid,
      venue: field(journal, 'Title') || field(journal, 'ISOAbbreviation'), journal: field(journal, 'Title') || undefined,
      volume: field(issue, 'Volume') || undefined, pages: field(child(a, 'Pagination'), 'MedlinePgn') || undefined,
      ...(published.year ? published : pubmedDate(child(issue, 'PubDate'))),
      doi: doi(identifier('doi')) ?? doi(content(children(a, 'ELocationID').find(v => v.attribs.EIdType === 'doi' && v.attribs.ValidYN !== 'N'))),
      // A PMCID alone is not proof that the paper belongs to the open-access subset.
      openAccess: !!opts.openAccessOnly && !!pmcid, citationCount: 0
    })
  }
  return keep(papers, opts)
}

// ERIC's default fields omit the venue, access flags and publisher link. Ask for them.
// https://eric.ed.gov/?api
async function eric(query: string, opts: IndexOptions): Promise<ScholarPaper[]> {
  const words = query.match(/[\p{L}\p{N}]+/gu)?.filter(w => !/^(and|or|not)$/i.test(w)) ?? []
  if (!words.length) return []
  let search = '(' + words.join(' AND ') + ') AND peerreviewed:T'
  if (opts.fromYear || opts.cutoff) search += ' AND publicationdateyear:[' + (opts.fromYear ?? '*') + ' TO ' + (opts.cutoff?.slice(0, 4) || '*') + ']'
  if (opts.openAccessOnly) search += ' AND e_fulltextactual:1 AND e_fulltextauth:1'
  const fields = 'id,title,author,description,publicationdateyear,publicationdate,source,url,e_fulltextauth,e_fulltextactual'
  const params = new URLSearchParams({ search, format: 'json', rows: size(opts), fields })
  const data = await getJson('https://api.ies.ed.gov/eric/?' + params, opts.signal)
  if (!Array.isArray(data?.response?.docs)) throw new Error('ERIC did not return article records.')
  const papers: ScholarPaper[] = []
  for (const r of data.response.docs) {
    const ericId = text(r?.id).toUpperCase()
    if (!/^E[JD]\d+$/.test(ericId) || !r.title) continue
    // e_fulltextexists can be true even when the file is not publicly authorized.
    const available = Number(r.e_fulltextauth) === 1 && Number(r.e_fulltextactual) === 1
    const authors = list(r.author).map(value => text(value).replace(/^([^,]+),\s*([^,]+)$/, '$2 $1')).filter(Boolean)
    papers.push({
      source: 'eric', ericId, title: plain(r.title), abstract: plain(r.description), authors,
      venue: text(r.source), ...publication(r.publicationdate || r.publicationdateyear), doi: doi(r.url),
      openAccess: available, citationCount: 0,
      pdfUrls: available ? ['https://files.eric.ed.gov/fulltext/' + ericId + '.pdf'] : []
    })
  }
  return keep(papers, opts)
}

export const academicIndexes: PaperIndex[] = [
  { id: 'europepmc', name: 'Europe PMC', search: europePmc },
  { id: 'biorxiv', name: 'bioRxiv', search: (query, opts) => europePmc(query, opts, 'biorxiv') },
  { id: 'medrxiv', name: 'medRxiv', search: (query, opts) => europePmc(query, opts, 'medrxiv') },
  { id: 'preprints', name: 'Other preprints', search: (query, opts) => europePmc(query, opts, 'preprints') },
  { id: 'pubmed', name: 'PubMed', search: pubmed },
  { id: 'eric', name: 'ERIC', search: eric }
]
