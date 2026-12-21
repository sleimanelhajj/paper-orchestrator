import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  appendPaper,
  buildBibtex,
  withAccess,
  configureScholarTiming,
  generateCitationKey,
  isPaperAllowed,
  searchPapers,
  uniqueKeys,
  type ScholarPaper
} from '../src/engine/scholar'

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
}

beforeEach(() => configureScholarTiming({ s2IntervalMs: 1, s2KeyedIntervalMs: 1, openAlexIntervalMs: 1, retryBaseMs: 5, maxRetries: 3 }))
afterEach(() => vi.unstubAllGlobals())

describe('isPaperAllowed', () => {
  it('excludes papers after the cutoff month and keeps earlier ones', () => {
    expect(isPaperAllowed({ publicationDate: '2024-05-01' }, '2024-06')).toBe(true)
    expect(isPaperAllowed({ publicationDate: '2024-07-10' }, '2024-06')).toBe(false)
    expect(isPaperAllowed({ publicationDate: '2024-06-30' }, '2024-06')).toBe(true)
    expect(isPaperAllowed({ publicationDate: '2024-06-30' }, '2024-06-29')).toBe(false)
    expect(isPaperAllowed({ year: 2025 }, '2024-06')).toBe(false)
    expect(isPaperAllowed({ year: 2023 }, '2024-06')).toBe(true)
    expect(isPaperAllowed({}, '2024-06')).toBe(true)
  })
})

describe('keys and bibtex', () => {
  it('generates ASCII keys and makes them unique', () => {
    const k = generateCitationKey(['José Müller'], 2021, 'The Attention-Based Study of Things')
    expect(k).toBe('Muller2021AttentionbasedThings')
    expect(uniqueKeys(['A1', 'A1', 'A1', 'B2'])).toEqual(['A1', 'A1a', 'A1b', 'B2'])
  })
  it('builds a single entry using the selected metadata even if S2 BibTeX is stale', () => {
    const base: ScholarPaper = { source: 's2', title: 'A & B_x', authors: ['Ann Lee'], venue: 'ICML', year: 2020, abstract: 'x', citationCount: 1 }
    const cached = buildBibtex({ ...base, bibtex: '@Article{Old,\n title={T}\n}' }, 'Lee2020AB')
    expect(cached).toEqual(buildBibtex(base, 'Lee2020AB'))
    expect(generateCitationKey(['Lee, Ann'], NaN, 'A test')).toEqual('LeendTest')
    expect(buildBibtex({ ...base, source: 'local', venue: 'Imported PDF' }, 'Imported')).not.toContain('howpublished')
    const built = buildBibtex(base, 'Lee2020AB')
    expect(built).toContain('@inproceedings{Lee2020AB,')
    expect(built).toContain('A \\& B\\_x')
  })
})

describe('record identity', () => {
  const base: ScholarPaper = { source: 's2', title: 'Survey results', authors: ['Ann Lee'], venue: '', year: 2020, abstract: 'x', citationCount: 1 }
  it('normalizes old resolver URLs and preserves distinct identifiers, authors and years', () => {
    const list: ScholarPaper[] = []
    appendPaper(list, { ...base, doi: 'https://doi.org/10.1000/ABC_1?utm=a' })
    appendPaper(list, { ...base, doi: '10.1000/other' })
    appendPaper(list, { ...base, doi: '10.1000/abc_1', journal: 'Journal', abstract: 'longer' })
    appendPaper(list, { ...base, authors: ['Ana Bush'] })
    appendPaper(list, { ...base, year: 2021 })
    expect(list).toHaveLength(4)
    expect(list[0]).toMatchObject({ doi: '10.1000/ABC_1', abstract: 'longer' })
    expect(list[1].abstract).toBe('x')
    expect(buildBibtex(list[0], 'Lee')).toContain('doi={10.1000/ABC\\_1}')
    expect(buildBibtex(list[0], 'Lee')).toContain('journal={Journal}')
    expect(withAccess(list[0], { ...list[1], pdfUrls: ['https://example.org/other.pdf'] })).toBe(list[0])
  })
})

describe('searchPapers', () => {
  it('sends the API key, filters by cutoff, and retries on 429', async () => {
    let calls = 0
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      calls++
      if (calls === 1) return json({}, 429, { 'retry-after': '0' })
      expect((init?.headers as Record<string, string>)['x-api-key']).toBe('KEY')
      expect(String(url)).toContain('semanticscholar.org')
      return json({
        data: [
          { title: 'Old Paper', year: 2020, publicationDate: '2020-01-01', abstract: 'a', authors: [{ name: 'A B' }], citationCount: 3 },
          { title: 'Future Paper', year: 2031, publicationDate: '2031-01-01', abstract: 'a', authors: [], citationCount: 9 }
        ]
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    const r = await searchPapers('q', { apiKey: 'KEY', cutoff: '2024-06' })
    expect(calls).toBe(2)
    expect(r.papers.map((p) => p.title)).toEqual(['Old Paper'])
  })

  it('falls back to OpenAlex when Semantic Scholar keeps failing', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('semanticscholar')) return json({}, 500)
      return json({
        results: [
          {
            title: 'OA Paper',
            publication_year: 2022,
            publication_date: '2022-03-04',
            cited_by_count: 5,
            authorships: [{ author: { display_name: 'Zed Q' } }],
            abstract_inverted_index: { Hello: [0], world: [1] },
            doi: 'https://doi.org/10.1000/x'
          }
        ]
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    const r = await searchPapers('q', { cutoff: '2024-06' })
    expect(r.papers[0]).toMatchObject({ title: 'OA Paper', abstract: 'Hello world', doi: '10.1000/x', source: 'openalex' })
    expect(r.error).toBeUndefined()
  })

  it('quickly falls back for an unkeyed review without retrying a rate-limited search', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes('semanticscholar') ? json({}, 429) : json({ results: [{ title: 'Found on OpenAlex', publication_year: 2020 }] }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await searchPapers('q', { quickFallback: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.papers[0].source).toBe('openalex')
  })

  it('reports an error instead of throwing when everything is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    const r = await searchPapers('q', {})
    expect(r.papers).toEqual([])
    expect(r.error).toMatch(/offline/)
  })
})

describe('Semantic Scholar pacing', () => {
  it('ships at most 1 request per second with an API key, and slower without one', async () => {
    const { DEFAULT_SCHOLAR_TIMING } = await import('../src/engine/scholar')
    expect(DEFAULT_SCHOLAR_TIMING.s2KeyedIntervalMs).toBeGreaterThanOrEqual(1000)
    expect(DEFAULT_SCHOLAR_TIMING.s2IntervalMs).toBeGreaterThanOrEqual(DEFAULT_SCHOLAR_TIMING.s2KeyedIntervalMs)
  })

  it('spaces keyed requests at least 1 second apart', async () => {
    const { DEFAULT_SCHOLAR_TIMING, configureScholarTiming, searchSemanticScholar } = await import('../src/engine/scholar')
    configureScholarTiming({ ...DEFAULT_SCHOLAR_TIMING })
    const sent: number[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: { headers?: Record<string, string> }) => {
      expect(init?.headers?.['x-api-key']).toBe('k')
      sent.push(Date.now())
      return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }))
    await Promise.all([searchSemanticScholar('a', { apiKey: 'k' }), searchSemanticScholar('b', { apiKey: 'k' }), searchSemanticScholar('c', { apiKey: 'k' })])
    expect(sent).toHaveLength(3)
    for (let i = 1; i < sent.length; i++) expect(sent[i] - sent[i - 1]).toBeGreaterThanOrEqual(1000)
  }, 15000)
})
