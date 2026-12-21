import { afterEach, describe, expect, it, vi } from 'vitest'
import { globalIndexes } from '../src/engine/indexes/global'
import { getJson } from '../src/engine/indexes/request'

vi.mock('../src/engine/indexes/request', () => ({ getJson: vi.fn() }))
const get = vi.mocked(getJson)
const signal = new AbortController().signal
const options = { signal, limit: 10, fromYear: 2022, cutoff: '2024-02' }
const index = (id: string) => globalIndexes.find(i => i.id === id)!
const url = () => new URL(get.mock.calls[0][0])
afterEach(() => vi.resetAllMocks())

describe('Global publication indexes', () => {
  it('normalizes Crossref JATS, date parts and names without assuming TDM links are open', async () => {
    const article = {
      DOI: '10.1000/study', type: 'journal-article', published: { 'date-parts': [[2024, 2, 1]] }, title: ['Graph <i>methods</i>'],
      author: [{ given: 'Iris', family: 'Ng' }, { name: 'Study Group' }], 'container-title': ['A Journal'],
      abstract: '<jats:p>A &amp; B.</jats:p><jats:p>Second paragraph.</jats:p>', 'is-referenced-by-count': 3,
      link: [{ URL: 'http://example.org/review.pdf', 'content-version': 'vor', 'content-type': 'application/pdf' }]
    }
    const license = [{ URL: 'https://creativecommons.org/licenses/by/4.0/', 'content-version': 'vor' }]
    get.mockResolvedValue({ message: { items: [article, { ...article, DOI: '10.1000/open', license },
      { ...article, DOI: '10.1000/future', published: { 'date-parts': [[2024, 3]] } }] } })
    const result = await index('crossref').search('A & B', options)
    expect(url().searchParams.get('query.bibliographic')).toBe('A & B')
    expect(url().searchParams.get('filter')).toContain('until-pub-date:2024-02-29')
    expect(result).toHaveLength(2)
    expect(result[0]).toMatchObject({ source: 'crossref', journal: 'A Journal', title: 'Graph methods', publicationDate: '2024-02-01',
      authors: ['Iris Ng', 'Study Group'], abstract: 'A & B. Second paragraph.', citationCount: 3, openAccess: false, pdfUrls: [] })
    expect(result[1].pdfUrls).toEqual(['https://example.org/review.pdf'])
    expect(await index('crossref').search('query', { ...options, openAccessOnly: true })).toEqual([result[1]])
  })

  it('restricts DataCite to papers and preprints and avoids making up arXiv download URLs', async () => {
    const row = {
      titles: [{ title: 'Study one' }], types: { resourceTypeGeneral: 'Preprint' }, doi: '10.48550/arxiv.2401.01234',
      publicationYear: 2024, dates: [{ date: '2024', dateType: 'Issued' }, { date: '2024-01', dateType: 'Available' }],
      creators: [{ givenName: 'Una', familyName: 'Doe' }], identifiers: [{ identifier: '2401.01234', identifierType: 'arXiv' }],
      url: 'https://arxiv.org/abs/2401.01234', rightsList: [{ rightsUri: 'http://arxiv.org/licenses/nonexclusive-distrib/1.0/' }],
      descriptions: [{ descriptionType: 'Other', description: 'Metadata' }, { descriptionType: 'Abstract', description: 'Study text.' }]
    }
    get.mockResolvedValue({ data: [{ attributes: row }, { attributes: { ...row, types: { resourceTypeGeneral: 'Dataset' }, doi: '10.5555/data' } },
      { attributes: { ...row, doi: '10.5555/restricted', rightsList: [], contentUrl: 'https://archive.example/closed.pdf' } }] })
    const result = await index('datacite').search('words) OR ("outside', options)
    expect(url().searchParams.get('query')).toContain('titles.title:("words" AND "OR" AND "outside")^4')
    expect(url().searchParams.get('query')).toContain('descriptions.description:("words" AND "OR" AND "outside")) AND types.resourceTypeGeneral:')
    expect(url().searchParams.get('fields[dois]')).toContain('descriptions')
    expect(url().searchParams.get('page[size]')).toBe(String(options.limit))
    expect(url().searchParams.get('query')).toContain('publicationYear:[2022 TO 2024]')
    expect(result).toHaveLength(2)
    expect(result[0]).toMatchObject({ title: 'Study one', authors: ['Una Doe'], source: 'datacite', abstract: 'Study text.',
      publicationDate: '2024-01', openAccess: true, pdfUrls: [], landingUrls: [row.url], arxivId: '2401.01234' })
    expect(result[1].pdfUrls).toEqual([])
    expect(result[1].landingUrls).toEqual([])
  })

  it('applies the exact cutoff to DataCite records after its year-only query', async () => {
    const record = (date: string) => ({ attributes: {
      doi: '10.1234/' + date, titles: [{ title: date }], publicationYear: 2024, types: { resourceTypeGeneral: 'JournalArticle' },
      dates: [{ date, dateType: 'Issued' }]
    } })
    get.mockResolvedValue({ data: [record('2024-02-29'), record('2024-03-01')] })
    const rows = await index('datacite').search('machine learning', { ...options, fromYear: undefined })
    expect(url().searchParams.get('query')).toContain('publicationYear:[* TO 2024]')
    expect(rows.map(row => row.publicationDate)).toEqual(['2024-02-29'])
  })

  it('extracts OpenAIRE singleton and array nodes, restricting links to open instances only', async () => {
    const paper = {
      title: [{ $: 'Translated' }, { '@classid': 'main title', $: 'Official' }], creator: { $: 'Research Team' },
      dateofacceptance: { $: '2023-09-01' }, description: { $: '<p>Abstract.</p>' }, journal: { $: 'Journal' },
      children: { instance: [
        { accessright: { '@classid': 'OPEN' }, alternateidentifier: { '@classid': 'doi', $: '10.1234/paper' },
          url: { $: 'http://example.edu/article.pdf' }, webresource: [{ url: { $: 'https://example.edu/article.pdf' } }, { url: { $: 'https://example.edu/post' } }] },
        { accessright: { '@classid': 'OPEN' }, alternateidentifier: { '@classid': 'doi', $: '10.1234/other' },
          url: { $: 'https://example.edu/other.pdf' } },
        { accessright: { '@classid': 'CLOSED' }, url: { $: 'https://example.edu/paywalled.pdf' } }
      ] }
    }
    get.mockResolvedValue({ response: { results: { result: { metadata: { 'oaf:entity': { 'oaf:result': paper } } } } } })
    const result = await index('openaire').search('graph methods', { ...options, openAccessOnly: true })
    expect(url().searchParams.get('OA')).toBe('true')
    expect(url().searchParams.get('fromDateAccepted')).toBe('2022-01-01')
    expect(get.mock.calls[0][1]).toBe(signal)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ title: 'Official', authors: ['Research Team'], publicationDate: '2023-09-01',
      doi: '10.1234/paper', source: 'openaire', venue: 'Journal', abstract: 'Abstract.', openAccess: true,
      pdfUrls: ['https://example.edu/article.pdf'], landingUrls: ['https://example.edu/post'] })
  })

  it('distinguishes no results from a failed index request', async () => {
    get.mockResolvedValueOnce({ response: { header: { total: { $: 0 } } } })
    expect(await index('openaire').search('unknown', options)).toEqual([])
    for (const source of globalIndexes) {
      get.mockResolvedValueOnce({ error: 'service unavailable' })
      await expect(source.search('test', options)).rejects.toThrow('Unexpected')
      get.mockRejectedValueOnce(new Error('Aborted'))
      await expect(source.search('test', options)).rejects.toThrow('Aborted')
    }
  })
})
