/**
 * Scholarly search for the literature agent. TypeScript replacement for PaperOrchestra's
 * utils/scholar_utils.py (Copyright 2026 Google LLC, Apache-2.0) and for the Gemini
 * Google-Search grounding step. Citation records come from public indexes or attached files.
 */
import { sleep } from './util'

export interface ScholarPaper {
  source: 's2' | 'openalex' | 'local' | 'crossref' | 'datacite' | 'openaire' | 'europepmc' | 'pubmed' | 'eric' | 'arxiv' | 'openreview' | 'hal' | 'plos' | 'inspire' | 'osti' | 'doaj' | 'nasa' | 'dblp'
  foundIn?: string[]
  openAccess?: boolean
  pmcid?: string
  pmid?: string
  ericId?: string
  openAlexId?: string
  landingUrls?: string[]
  pdfUrls?: string[]
  title: string
  authors: string[]
  venue: string
  year: number | null
  abstract: string
  citationCount: number
  conference?: boolean
  journal?: string
  volume?: string
  pages?: string
  /** YYYY-MM-DD, YYYY-MM or YYYY when known. */
  publicationDate?: string
  doi?: string
  arxivId?: string
  /** Legacy Semantic Scholar cache field. Never emitted as trusted markup. */
  bibtex?: string
}

// ---------------------------------------------------------------------------
// Shared rate limiting + retry
// ---------------------------------------------------------------------------

export class RateLimiter {
  private chain: Promise<void> = Promise.resolve()
  private nextAt = 0
  constructor(public minIntervalMs: number) {}

  /** Resolves when the caller may send its request. Calls are served strictly in order. */
  schedule(signal?: AbortSignal): Promise<void> {
    const p = this.chain.then(async () => {
      const wait = this.nextAt - Date.now()
      if (wait > 0) await sleep(wait, signal)
      this.nextAt = Date.now() + this.minIntervalMs
    })
    this.chain = p.catch(() => undefined)
    return p
  }

  /** Delays every queued request, e.g. after a 429. */
  penalize(ms: number): void {
    this.nextAt = Math.max(this.nextAt, Date.now() + ms)
  }
}

export interface ScholarTiming {
  /** Minimum gap between Semantic Scholar requests without an API key. */
  s2IntervalMs: number
  /** Minimum gap with an API key. Keys start at 1 request per second on all endpoints. */
  s2KeyedIntervalMs: number
  openAlexIntervalMs: number
  retryBaseMs: number
  maxRetries: number
  timeoutMs: number
}

/** Shipped pacing. Semantic Scholar's introductory key limit is 1 request/second; 1050 ms keeps clock jitter from ever fitting two requests into one second. */
export const DEFAULT_SCHOLAR_TIMING: Readonly<ScholarTiming> = Object.freeze({
  s2IntervalMs: 1100,
  s2KeyedIntervalMs: 1050,
  openAlexIntervalMs: 150,
  retryBaseMs: 2000,
  maxRetries: 4,
  timeoutMs: 20000
})

const timing: ScholarTiming = { ...DEFAULT_SCHOLAR_TIMING }

// One limiter per service for the whole process, so parallel searches share the budget.
const s2Limiter = new RateLimiter(timing.s2IntervalMs)
const openAlexLimiter = new RateLimiter(timing.openAlexIntervalMs)

/** Test hook: override delays. */
export function configureScholarTiming(overrides: Partial<ScholarTiming>): void {
  Object.assign(timing, overrides)
  s2Limiter.minIntervalMs = timing.s2IntervalMs
  openAlexLimiter.minIntervalMs = timing.openAlexIntervalMs
}

export class ScholarError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
    this.name = 'ScholarError'
  }
}

function retryAfterMs(res: Response): number | null {
  const h = res.headers.get('retry-after')
  if (!h) return null
  const s = Number(h)
  if (Number.isFinite(s)) return Math.min(s * 1000, 60000)
  const d = Date.parse(h)
  return Number.isNaN(d) ? null : Math.min(Math.max(0, d - Date.now()), 60000)
}

async function limitedGetJSON(
  url: string,
  limiter: RateLimiter,
  headers: Record<string, string>,
  signal?: AbortSignal,
  retries = timing.maxRetries
): Promise<unknown> {
  let lastErr: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw new Error('aborted')
    await limiter.schedule(signal)
    const timeout = AbortSignal.timeout(timing.timeoutMs)
    const sig = signal ? AbortSignal.any([signal, timeout]) : timeout
    let res: Response
    try {
      res = await fetch(url, { headers, signal: sig })
    } catch (e) {
      if (signal?.aborted) throw e
      lastErr = e
      const wait = timing.retryBaseMs * 2 ** attempt
      limiter.penalize(wait)
      continue
    }
    if (res.ok) return res.json()
    if (res.status === 429 || res.status >= 500) {
      const wait = retryAfterMs(res) ?? timing.retryBaseMs * 2 ** attempt
      lastErr = new ScholarError(`HTTP ${res.status} from ${new URL(url).host}`, res.status)
      limiter.penalize(wait)
      continue
    }
    throw new ScholarError(`HTTP ${res.status} from ${new URL(url).host}`, res.status)
  }
  throw lastErr instanceof Error ? lastErr : new ScholarError('Request failed after retries')
}

// ---------------------------------------------------------------------------
// Cutoff handling (port of HybridLiteratureAgent._is_paper_allowed)
// ---------------------------------------------------------------------------

/** True when the paper was published on or before the cutoff ("YYYY-MM" or "YYYY-MM-DD"). */
export function isPaperAllowed(paper: { publicationDate?: string; year?: number | null }, cutoff: string | undefined): boolean {
  if (!cutoff) return true
  const c = cutoff.split('-').map((x) => parseInt(x, 10))
  if (c.some((n) => Number.isNaN(n))) return true
  const [cy, cm = 12, cd = 31] = c
  let py: number | undefined
  let pm: number | undefined
  let pd: number | undefined
  if (paper.publicationDate) {
    const p = String(paper.publicationDate)
      .split('-')
      .map((x) => parseInt(x, 10))
    if (!p.some((n) => Number.isNaN(n))) [py, pm, pd] = p
  }
  if (py === undefined && paper.year) py = Number(paper.year)
  if (py === undefined) return true
  if (py > cy) return false
  if (py < cy) return true
  if (pm === undefined) return true
  if (pm > cm) return false
  if (pm < cm) return true
  if (pd === undefined) return true
  return pd <= cd
}

// ---------------------------------------------------------------------------
// Semantic Scholar
// ---------------------------------------------------------------------------

const S2_BASE = 'https://api.semanticscholar.org/graph/v1'
const S2_FIELDS =
  'title,authors,venue,year,abstract,citationCount,journal,publicationDate,externalIds,isOpenAccess,openAccessPdf'

export function pmcId(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined
  const id = String(value).match(/^(?:https?:\/\/(?:www\.ncbi\.nlm\.nih\.gov\/pmc|pmc\.ncbi\.nlm\.nih\.gov)\/articles\/)?(?:PMC)?(\d{1,12})\/?$/i)
  return id ? 'PMC' + id[1] : undefined
}

function pdfLinks(urls: unknown[]): string[] {
  return [...new Set(urls.filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u))
    .map(u => u.replace(/^http:/i, 'https:')))].slice(0, 4)
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function fromS2(r: any): ScholarPaper | null {
  if (!r || typeof r.title !== 'string' || !r.title.trim()) return null
  const j = r.journal || {}
  const arxiv = r.externalIds?.ArXiv
  const arxivUrl = typeof arxiv === 'string' && /^(?:[\w.-]+\/)?\d{4}(?:\.\d{4,5}|\d{3})(?:v\d+)?$/.test(arxiv)
    ? 'https://arxiv.org/pdf/' + arxiv : undefined
  const pdfUrls = pdfLinks([arxivUrl, r.openAccessPdf?.url])
  return {
    source: 's2',
    pmcid: pmcId(r.externalIds?.PubMedCentral),
    openAccess: r.isOpenAccess === true || !!pdfUrls.length,
    pdfUrls,
    title: r.title.trim(),
    authors: Array.isArray(r.authors) ? r.authors.map((a: any) => String(a?.name ?? '')).filter(Boolean) : [],
    venue: j.name || r.venue || '',
    year: typeof r.year === 'number' ? r.year : null,
    abstract: typeof r.abstract === 'string' ? r.abstract : '',
    citationCount: typeof r.citationCount === 'number' ? r.citationCount : 0,
    journal: j.name || undefined,
    volume: j.volume || undefined,
    pages: j.pages || undefined,
    publicationDate: r.publicationDate || undefined,
    doi: canonicalDoi(r.externalIds?.DOI),
    pmid: String(r.externalIds?.PubMed ?? '').match(/^\d+$/)?.[0],
    arxivId: arxivUrl ? arxiv : undefined
  }
}

export async function searchSemanticScholar(
  query: string,
  opts: { limit?: number; apiKey?: string; signal?: AbortSignal; quickFallback?: boolean; openAccessOnly?: boolean } = {}
): Promise<ScholarPaper[]> {
  const limit = opts.limit ?? 15
  const url = `${S2_BASE}/paper/search?${new URLSearchParams({ query, limit: String(limit), fields: S2_FIELDS })}`
  const headers: Record<string, string> = opts.apiKey ? { 'x-api-key': opts.apiKey } : {}
  s2Limiter.minIntervalMs = opts.apiKey ? timing.s2KeyedIntervalMs : timing.s2IntervalMs
  const json = (await limitedGetJSON(opts.openAccessOnly ? url + '&openAccessPdf' : url, s2Limiter, headers, opts.signal, opts.quickFallback ? 0 : timing.maxRetries)) as any
  const data: any[] = Array.isArray(json?.data) ? json.data : []
  return data.map(fromS2).filter((p): p is ScholarPaper => p !== null && (!opts.openAccessOnly || !!p.openAccess))
}

// ---------------------------------------------------------------------------
// OpenAlex (fallback, no key)
// ---------------------------------------------------------------------------

function invertedIndexToText(idx: Record<string, number[]> | null | undefined): string {
  if (!idx || typeof idx !== 'object') return ''
  const words: string[] = []
  for (const [w, positions] of Object.entries(idx)) for (const p of positions) words[p] = w
  return words.filter((w) => w !== undefined).join(' ')
}

function fromOpenAlex(r: any): ScholarPaper | null {
  const title = r?.title ?? r?.display_name
  if (typeof title !== 'string' || !title.trim()) return null
  const doi = canonicalDoi(r.doi)
  const bib = r.biblio || {}
  const pages = bib.first_page ? (bib.last_page && bib.last_page !== bib.first_page ? `${bib.first_page}--${bib.last_page}` : bib.first_page) : undefined
  const src = r.primary_location?.source
  const locations = [r.best_oa_location, r.primary_location, ...(Array.isArray(r.locations) ? r.locations : [])]
  const pdfUrls = pdfLinks(locations.filter(loc => loc?.is_oa === true).map(loc => loc.pdf_url))
  return {
    source: 'openalex',
    pmcid: pmcId(r.ids?.pmcid),
    openAlexId: r.id?.match?.(/(W\d+)$/)?.[1],
    landingUrls: pdfLinks(locations.filter(loc => loc?.is_oa === true).map(loc => loc.landing_page_url)),
    openAccess: r.open_access?.is_oa === true || locations.some(loc => loc?.is_oa === true),
    pdfUrls,
    title: title.trim(),
    authors: Array.isArray(r.authorships) ? r.authorships.map((a: any) => String(a?.author?.display_name ?? '')).filter(Boolean) : [],
    venue: src?.display_name || '',
    year: typeof r.publication_year === 'number' ? r.publication_year : null,
    abstract: invertedIndexToText(r.abstract_inverted_index),
    citationCount: typeof r.cited_by_count === 'number' ? r.cited_by_count : 0,
    journal: src?.type === 'journal' ? src.display_name : undefined,
    volume: bib.volume || undefined,
    pages,
    publicationDate: r.publication_date || undefined,
    doi
  }
}

export async function searchOpenAlex(query: string, opts: { limit?: number; signal?: AbortSignal; openAccessOnly?: boolean; quickFallback?: boolean } = {}): Promise<ScholarPaper[]> {
  const url = `https://api.openalex.org/works?${new URLSearchParams({ search: query, 'per-page': String(opts.limit ?? 15) })}`
  const json = (await limitedGetJSON(opts.openAccessOnly ? url + '&filter=is_oa:true' : url, openAlexLimiter, {}, opts.signal, opts.quickFallback ? 0 : timing.maxRetries)) as any
  const data: any[] = Array.isArray(json?.results) ? json.results : []
  return data.map(fromOpenAlex).filter((p): p is ScholarPaper => p !== null && (!opts.openAccessOnly || !!p.openAccess))
}

export interface Discovery {
  // Each result, including a preprint or supplementary record, must match its own DOI.
  details: Map<string, ScholarPaper>
  newCitations: ScholarPaper[]
  references: ScholarPaper[]
  errors: string[]
}

export function canonicalDoi(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined
  let doi = input.trim().replace(/^doi:\s*/i, '')
  if (/^https?:\/\/(?:dx\.)?doi\.org\//i.test(doi)) {
    try {
      doi = decodeURIComponent(new URL(doi).pathname.slice(1))
    } catch { return undefined }
  }
  return /^10\.\d{4,9}\/[^\s{}"\\]+$/i.test(doi) ? doi : undefined
}

function surname(name: string): string {
  const first = name.trim().split(',')[0]
  return name.includes(',') ? first : first.split(/\s+/).at(-1) ?? ''
}

/** Reject conflicting identifiers before falling back to title, date and author. */
export function sameWork(a: ScholarPaper, b: ScholarPaper): boolean {
  if (a === b) return true
  let shared = false
  for (const key of ['doi', 'pmid', 'pmcid', 'arxivId', 'ericId', 'openAlexId'] as const) {
    const left = key === 'doi' ? canonicalDoi(a.doi) ?? a.doi : a[key]
    const right = key === 'doi' ? canonicalDoi(b.doi) ?? b.doi : b[key]
    if (!left || !right) continue
    if (String(left).trim().toLowerCase() !== String(right).trim().toLowerCase()) return false
    shared = true
  }
  if (shared) return true
  const yearA = a.year || Number(a.publicationDate?.slice(0, 4))
  const yearB = b.year || Number(b.publicationDate?.slice(0, 4))
  if (yearA && yearB && yearA !== yearB) return false
  const title = normalizeTitle(a.title)
  if (!title || title !== normalizeTitle(b.title)) return false
  const authorA = normalizeTitle(surname(a.authors[0] ?? ''))
  const authorB = normalizeTitle(surname(b.authors[0] ?? ''))
  if (authorA && authorB) return authorA === authorB
  return !!yearA && yearA === yearB && (title.length > 10 || (!!a.venue && a.venue === b.venue))
}

function usableDoi(input?: string): string | undefined {
  const doi = canonicalDoi(input)?.toLowerCase()
  return doi && /^10\.\d{4,9}\/[-._;()/:a-z0-9+]{1,160}$/.test(doi) ? doi : undefined
}

async function alexWorks(params: URLSearchParams, signal: AbortSignal): Promise<any[]> {
  const data = await limitedGetJSON('https://api.openalex.org/works?' + params, openAlexLimiter, {}, signal, 0) as any
  return Array.isArray(data?.results) ? data.results : []
}

export async function findAccess(papers: ScholarPaper[], signal: AbortSignal, follow = false): Promise<Discovery> {
  const details = new Map<string, ScholarPaper>()
  const errors: string[] = []
  const dois = [...new Set(papers.map(p => usableDoi(p.doi)).filter((d): d is string => !!d))]
  const seeds = new Set<string>()
  const references = new Set<string>()
  const safe = async (task: string, run: () => Promise<any[]>): Promise<any[]> => {
    try { return await run() } catch (e) {
      signal.throwIfAborted()
      errors.push(task + ' · ' + ((e as Error).message ?? 'unavailable').slice(0, 100))
      return []
    }
  }
  for (let start = 0; start < dois.length; start += 15) {
    const batch = dois.slice(start, start + 15)
    const hits = await safe('OpenAlex records', () => alexWorks(new URLSearchParams({
      filter: 'doi:' + batch.join('|'), per_page: '50',
      select: 'doi,title,id,ids,open_access,locations,best_oa_location,referenced_works'
    }), signal))
    for (const hit of hits) {
      const p = fromOpenAlex(hit)
      const doi = usableDoi(p?.doi)
      if (!doi || !p || !batch.includes(doi)) continue
      details.set(doi, p)
      if (follow && p.openAlexId) {
        seeds.add(p.openAlexId)
        if (Array.isArray(hit.referenced_works)) {
          for (const ref of hit.referenced_works.slice(0, 20)) {
            const match = String(ref).match(/(W\d+)$/)
            if (match) references.add(match[1])
          }
        }
      }
    }
    // Include OA records missing from OpenAlex. Only the selected public identifiers go to Europe PMC.
    const missing = batch.filter(doi => !details.get(doi)?.pmcid)
    if (!missing.length || follow) continue
    const pmc = await safe('Europe PMC', async () => {
      const q = new URLSearchParams({ query: missing.map(d => 'DOI:"' + d + '"').join(' OR '), format: 'json', pageSize: '50' })
      const data = await limitedGetJSON('https://www.ebi.ac.uk/europepmc/webservices/rest/search?' + q, openAlexLimiter, {}, signal, 0) as any
      return Array.isArray(data?.resultList?.result) ? data.resultList.result : []
    })
    for (const hit of pmc) {
      const doi = usableDoi(hit.doi)
      const id = pmcId(hit.pmcid)
      if (!doi || !id || !missing.includes(doi) || hit.isOpenAccess !== 'Y') continue
      const source = details.get(doi) ?? papers.find(p => usableDoi(p.doi) === doi)
      if (source) details.set(doi, { ...source, openAccess: true, pmcid: id })
    }
  }
  const expand = async (kind: string, ids: Set<string>): Promise<ScholarPaper[]> => {
    if (!ids.size) return []
    const hits = await safe(kind, () => alexWorks(new URLSearchParams({
      filter: kind + ':' + [...ids].slice(0, 80).join('|'), per_page: '40'
    }), signal))
    return hits.map(fromOpenAlex).filter((p): p is ScholarPaper => !!p)
  }
  return { details, errors, references: await expand('openalex', references), newCitations: await expand('cites', seeds) }
}

export function withAccess(paper: ScholarPaper, details?: ScholarPaper): ScholarPaper {
  if (!details || !sameWork(paper, details)) return paper
  return { ...paper, openAccess: paper.openAccess || details.openAccess,
    foundIn: [...new Set([...(paper.foundIn ?? [paper.source]), ...(details.foundIn ?? [])])],
    openAlexId: paper.openAlexId || details.openAlexId,
    arxivId: paper.arxivId || details.arxivId, pmid: paper.pmid || details.pmid, ericId: paper.ericId || details.ericId,
    pmcid: paper.pmcid || details.pmcid,
    pdfUrls: pdfLinks([...(paper.pdfUrls ?? []), ...(details.pdfUrls ?? [])]),
    landingUrls: pdfLinks([...(paper.landingUrls ?? []), ...(details.landingUrls ?? [])]) }
}

// Prefer exact DOI matches over weaker title matches, including cached resolver URLs.
export function appendPaper(records: ScholarPaper[], paper: ScholarPaper, limit = Infinity): void {
  if (!normalizeTitle(paper.title)) return
  const doi = canonicalDoi(paper.doi)
  const matches = records.filter(r => sameWork(r, paper))
  // A title-only result can describe several editions. Keep it separate if ambiguous.
  const existing = matches.length === 1 ? matches[0] :
    matches.find(r => r.doi?.toLowerCase() === doi?.toLowerCase())
  if (!existing) {
    if (records.length < limit) records.push({ ...paper, doi, year: paper.year || Number(paper.publicationDate?.slice(0, 4)) || null })
    return
  }
  if (normalizeTitle(existing.title) !== normalizeTitle(paper.title)) return
  Object.assign(existing, withAccess(existing, paper))
  existing.doi ||= doi
  if (existing.abstract.length < paper.abstract.length) existing.abstract = paper.abstract
  if (!existing.authors.length) existing.authors = paper.authors
  existing.year ||= paper.year
  existing.venue ||= paper.venue
  existing.journal ||= paper.journal
  existing.conference ||= paper.conference
  existing.volume ||= paper.volume
  existing.pages ||= paper.pages
}

export async function recentOpenAlex(query: string, since: string, until: string, signal: AbortSignal, openOnly?: boolean): Promise<ScholarPaper[]> {
  const rows = await alexWorks(new URLSearchParams({ search: query, per_page: '25',
    filter: 'from_publication_date:' + since + ',to_publication_date:' + until + (openOnly ? ',is_oa:true' : '')
  }), signal)
  return rows.map(fromOpenAlex).filter((p): p is ScholarPaper => !!p)
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface SearchResult {
  papers: ScholarPaper[]
  /** Set when every backend failed (network down, repeated 429...). */
  error?: string
}

/**
 * Searches Semantic Scholar, falling back to OpenAlex when S2 fails or returns nothing.
 * Papers published after `cutoff` are dropped. Never throws except on cancellation.
 */
export async function searchPapers(
  query: string,
  opts: { limit?: number; apiKey?: string; cutoff?: string; signal?: AbortSignal; quickFallback?: boolean; openAccessOnly?: boolean } = {}
): Promise<SearchResult> {
  let papers: ScholarPaper[] = []
  let error: string | undefined
  try {
    papers = await searchSemanticScholar(query, opts)
  } catch (e) {
    if (opts.signal?.aborted) throw e
    error = `Semantic Scholar: ${(e as Error).message}`
  }
  papers = papers.filter((p) => isPaperAllowed(p, opts.cutoff))
  if (papers.length === 0) {
    try {
      papers = (await searchOpenAlex(query, opts)).filter((p) => isPaperAllowed(p, opts.cutoff))
      if (papers.length > 0) error = undefined
    } catch (e) {
      if (opts.signal?.aborted) throw e
      error = `${error ? error + '; ' : ''}OpenAlex: ${(e as Error).message}`
    }
  }
  return { papers, error: papers.length === 0 ? error : undefined }
}

// ---------------------------------------------------------------------------
// Keys and BibTeX
// ---------------------------------------------------------------------------

const STOPWORDS = new Set(['the', 'a', 'an', 'in', 'on', 'at', 'for', 'to', 'of', 'and', 'is', 'are', 'with', 'by', 'study'])

function asciiFold(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

export function normalizeTitle(title: string): string {
  return asciiFold(title).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

/** Port of _generate_key: AuthorYearTitleWords, ASCII letters/digits only (LaTeX/BibTeX safe). */
export function generateCitationKey(authors: string[], year: number | null | undefined, title: string): string {
  const first = surname(authors[0] ?? '')
  const cleanAuthor = asciiFold(first).replace(/[^a-zA-Z]/g, '')
  const author = cleanAuthor ? cleanAuthor[0].toUpperCase() + cleanAuthor.slice(1).toLowerCase() : 'Unknown'
  const words = asciiFold(title)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS.has(w))
  const titlePart = words.slice(0, 2).map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'Paper'
  return `${author}${year && Number.isInteger(year) ? year : 'nd'}${titlePart}`
}

/** Makes keys unique by appending a, b, c... (upstream behaviour). Returns the final key per input, in order. */
export function uniqueKeys(baseKeys: string[]): string[] {
  const seen = new Set<string>()
  return baseKeys.map((base) => {
    let key = base
    let n = 0
    while (seen.has(key.toLowerCase())) {
      n++
      key = base + suffixFor(n)
    }
    seen.add(key.toLowerCase())
    return key
  })
}

function suffixFor(n: number): string {
  // 1->a ... 26->z, 27->aa
  let s = ''
  while (n > 0) {
    n--
    s = String.fromCharCode(97 + (n % 26)) + s
    n = Math.floor(n / 26)
  }
  return s
}

export function escapeBib(s: string): string {
  return String(s)
    .replace(/\\/g, ' ')
    .replace(/([&%$#_])/g, '\\$1')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// Older Library records use the venue field to describe how a PDF was added.
export function publicationVenue(value?: string): string {
  const venue = value?.trim() ?? ''
  return /^(?:User-provided|Imported) PDF$/i.test(venue) ? '' : venue
}

// Build from the same fields as the review. Cached provider BibTeX may describe
// a different version or contain additional entries and arbitrary TeX.
export function buildBibtex(p: ScholarPaper, key: string): string {
  const local = p.source === 'local'
  const venue = publicationVenue(p.venue)
  const conference = !local && venue && (/\b(conference|symposium|proceedings|workshop|ICML|ICLR|NeurIPS|CVPR|ACL)\b/i.test(venue) || p.conference)
  const type = p.journal ? 'article' : conference ? 'inproceedings' : 'misc'
  const fields = ['  title={{' + escapeBib(p.title) + '}}']
  if (p.authors.length) fields.push('  author={' + p.authors.map(escapeBib).join(' and ') + '}')
  if (p.journal) fields.push('  journal={' + escapeBib(p.journal) + '}')
  else if (venue) fields.push('  ' + (conference ? 'booktitle' : 'howpublished') + '={' + escapeBib(venue) + '}')
  const year = p.year || Number(p.publicationDate?.slice(0, 4))
  if (Number.isInteger(year) && year > 0) fields.push('  year={' + year + '}')
  if (p.volume) fields.push('  volume={' + escapeBib(p.volume) + '}')
  if (p.pages) fields.push('  pages={' + escapeBib(p.pages) + '}')
  const doi = canonicalDoi(p.doi)
  if (doi) fields.push('  doi={' + escapeBib(doi) + '}')
  if (p.arxivId) fields.push('  archivePrefix={arXiv}', '  eprint={' + escapeBib(p.arxivId) + '}')
  if (local && !doi) fields.push('  note={User-provided PDF. Check bibliographic details}')
  return '@' + type + '{' + key + ',\n' + fields.join(',\n') + '\n}'
}
