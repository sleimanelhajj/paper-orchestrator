import { beforeEach, describe, expect, it, vi } from 'vitest'
import { academicIndexes } from '../src/engine/indexes/academic'
import { getJson, getText } from '../src/engine/indexes/request'
import type { IndexOptions } from '../src/engine/indexes/types'

vi.mock('../src/engine/indexes/request', () => ({ getJson: vi.fn(), getText: vi.fn() }))
const json = vi.mocked(getJson)
const xml = vi.mocked(getText)
const opts: IndexOptions = { limit: 10, signal: new AbortController().signal, fromYear: 2020, cutoff: '2024-02' }
const query = (id: string, extra: Partial<IndexOptions> = {}) =>
  academicIndexes.find(p => p.id === id)!.search('computer science', { ...opts, ...extra })
const requested = () => new URL(json.mock.calls[0][0]).searchParams
beforeEach(() => { vi.resetAllMocks() })

describe('Europe PMC', () => {
  it('uses CORE metadata, honors precise dates and skips subscriber links and retractions', async () => {
    const record = {
      source: 'MED', pmid: '123', pmcid: 'PMC456', doi: '10.1234/sci', title: '<i>Design</i> &amp; learning',
      abstractText: '<h4>Findings</h4><p>Results with <b>mixed</b> content.</p>', firstPublicationDate: '2024-02-29',
      authorList: { author: [{ firstName: 'Alex', lastName: 'Lee' }, { fullName: 'Working Group' }] },
      journalInfo: { journal: { title: 'A journal' }, volume: '4' }, pageInfo: '50-64',
      citedByCount: 27, isOpenAccess: 'Y', fullTextUrlList: { fullTextUrl: [
        { availabilityCode: 'OA', documentStyle: 'pdf', url: 'https://example.org/download.pdf' },
        { availabilityCode: 'S', documentStyle: 'pdf', url: 'https://example.org/closed.pdf' },
        { availabilityCode: 'OA', documentStyle: 'html', url: 'https://example.org/paper' },
        { availabilityCode: 'F', documentStyle: 'pdf', url: 'file:///tmp/local.pdf' }
      ] }
    }
    json.mockResolvedValue({ resultList: { result: [
      record, { ...record, pubTypeList: { pubType: ['Retracted Publication'] } },
      { ...record, firstPublicationDate: '2024-03-01' },
      { ...record, firstPublicationDate: '2019-12-31' },
      { ...record, isOpenAccess: 'N', fullTextUrlList: {} }
    ] } })
    const result = await query('europepmc', { openAccessOnly: true })
    expect(requested().get('query')).toContain('FIRST_PDATE:[2020-01-01 TO 2024-02-29] AND OPEN_ACCESS:Y')
    expect(requested().get('resultType')).toBe('core')
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      source: 'europepmc', authors: ['Alex Lee', 'Working Group'], pmid: '123', pmcid: 'PMC456',
      title: 'Design & learning', abstract: 'Findings Results with mixed content.', venue: 'A journal',
      openAccess: true, citationCount: 27, doi: '10.1234/sci', pages: '50-64', volume: '4',
      pdfUrls: ['https://example.org/download.pdf'], landingUrls: ['https://example.org/paper']
    })
  })

  it('uses the filtered preprint route, keeping the original server name and DOI without guessing a PDF', async () => {
    json.mockResolvedValue({ resultList: { result: [{
      source: 'PPR', title: 'A preprint', bookOrReportDetails: { publisher: 'bioRxiv' }, authorString: 'Lee A, Test B',
      isOpenAccess: 'N', pubYear: '2023', doi: '10.1101/2023.01.01.123456',
      fullTextUrlList: { fullTextUrl: [{ availabilityCode: 'F', documentStyle: 'doi', url: 'https://doi.org/10.1101/2023.01.01.123456' }] }
    }] } })
    const [paper] = await query('biorxiv')
    expect(requested().get('query')).toContain('AND (SRC:PPR AND PUBLISHER:"bioRxiv")')
    expect(paper).toMatchObject({ source: 'europepmc', venue: 'bioRxiv', year: 2023, doi: '10.1101/2023.01.01.123456',
      authors: ['Lee A', 'Test B'], openAccess: false, pdfUrls: [], landingUrls: ['https://doi.org/10.1101/2023.01.01.123456'] })
  })
  it('keeps bioRxiv, medRxiv and other servers independent and distinguishes free links from indexed OA', async () => {
    const records = ['bioRxiv', 'medRxiv', 'PsyArXiv'].map(publisher => ({
      source: 'PPR', title: 'A preprint', bookOrReportDetails: { publisher }, pubYear: '2023',
      isOpenAccess: 'N', fullTextUrlList: { fullTextUrl: [
        { availabilityCode: 'F', documentStyle: 'doi', url: 'https://doi.org/10.64898/example' },
        { availabilityCode: 'OA', documentStyle: 'pdf', url: 'https://example.org/preprint.pdf' }
      ] }
    }))
    json.mockResolvedValue({ resultList: { result: [...records, { ...records[2], source: 'MED' }] } })
    const [other] = await query('preprints')
    expect(other.venue).toBe('PsyArXiv')
    expect(requested().get('query')).toContain('SRC:PPR NOT (PUBLISHER:"bioRxiv" OR PUBLISHER:"medRxiv")')
    json.mockClear()
    const results = await query('medrxiv')
    expect(requested().get('query')).toContain('SRC:PPR AND PUBLISHER:"medRxiv"')
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ venue: 'medRxiv', openAccess: false,
      pdfUrls: ['https://example.org/preprint.pdf'], landingUrls: ['https://doi.org/10.64898/example'] })
    expect((await query('biorxiv')).map(p => p.venue)).toEqual(['bioRxiv'])
    expect(await query('biorxiv', { openAccessOnly: true })).toEqual([])
  })
})

const pubmedXml = [
  '<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID>123</PMID><Article>',
  '<Journal><JournalIssue><PubDate><Year>2024</Year><Month>Mar</Month></PubDate></JournalIssue><Title>Journal</Title></Journal>',
  '<ArticleTitle>Learning <i>in class</i> &amp; online</ArticleTitle>',
  '<Abstract><AbstractText Label="AIM">Question.</AbstractText><AbstractText>Answer.</AbstractText></Abstract>',
  '<AuthorList><Author><LastName>Lee</LastName><ForeName>Alex</ForeName></Author><Author><CollectiveName>Research Group</CollectiveName></Author></AuthorList>',
  '<ArticleDate DateType="Electronic"><Year>2023</Year><Month>1</Month><Day>2</Day></ArticleDate></Article></MedlineCitation>',
  '<PubmedData><ArticleIdList><ArticleId IdType="pmc">PMC987</ArticleId><ArticleId IdType="doi">10.1234/first</ArticleId></ArticleIdList>',
  '<ReferenceList><Reference><ArticleIdList><ArticleId IdType="doi">10.1234/wrong</ArticleId></ArticleIdList></Reference></ReferenceList></PubmedData></PubmedArticle>',
  '<PubmedArticle><MedlineCitation><PMID>456</PMID><Article><Journal><JournalIssue><PubDate><Year>2022</Year><Month>Sep</Month></PubDate></JournalIssue></Journal>',
  '<ArticleTitle>Second</ArticleTitle><ELocationID EIdType="doi">10.1234/second</ELocationID></Article></MedlineCitation></PubmedArticle></PubmedArticleSet>'
].join('')

describe('PubMed', () => {
  it('batches EFetch and scopes IDs to the paper, retaining electronic and issue dates at their known precision', async () => {
    json.mockResolvedValue({ esearchresult: { idlist: ['123', '456'] } })
    xml.mockResolvedValue(pubmedXml)
    const papers = await query('pubmed')
    expect(requested().get('maxdate')).toBe('2024/02/29')
    expect(requested().get('mindate')).toBe('2020/01/01')
    expect(xml).toHaveBeenCalledTimes(1)
    expect(new URL(xml.mock.calls[0][0]).searchParams.get('id')).toBe('123,456')
    expect(papers[0]).toMatchObject({
      source: 'pubmed', pmid: '123', pmcid: 'PMC987', title: 'Learning in class & online', venue: 'Journal',
      abstract: 'AIM: Question. Answer.', authors: ['Alex Lee', 'Research Group'], publicationDate: '2023-01-02',
      openAccess: false, doi: '10.1234/first'
    })
    expect(papers[1]).toMatchObject({ publicationDate: '2022-09', doi: '10.1234/second' })
  })

  it('uses the explicit PMC Open Access filter and requires a matching PMID and PMCID for OA results', async () => {
    json.mockResolvedValue({ esearchresult: { idlist: ['123', '456'] } })
    xml.mockResolvedValue(pubmedXml)
    const papers = await query('pubmed', { openAccessOnly: true })
    expect(requested().get('term')).toContain('pubmed pmc open access[filter]')
    expect(papers).toHaveLength(1)
    expect(papers[0].openAccess).toBe(true)
    expect(papers[0].pdfUrls).toBeUndefined()
    json.mockResolvedValue({ esearchresult: { idlist: ['456'] } })
    await expect(query('pubmed', { openAccessOnly: true })).resolves.toEqual([])
  })

  it('avoids empty and cancelled fetches and rejects malformed responses', async () => {
    json.mockResolvedValueOnce({ esearchresult: { idlist: [] } })
    await expect(query('pubmed')).resolves.toEqual([])
    json.mockResolvedValue({ esearchresult: { idlist: ['123'] } })
    await expect(query('pubmed', { signal: AbortSignal.abort() })).rejects.toThrow()
    expect(xml).not.toHaveBeenCalled()
    xml.mockResolvedValue('<error>Temporarily unavailable</error>')
    await expect(query('pubmed')).rejects.toThrow(/article records/)
  })
})

describe('ERIC', () => {
  it('restricts full texts to authorized copies and normalizes dates with unknown months and days', async () => {
    const r = { title: 'A subject', author: ['Lee, Alex'], source: 'Journal', description: 'An abstract.',
      url: 'http://dx.doi.org/10.1234/example', publicationdate: '2022-04-00', e_fulltextexists: 1, e_fulltextauth: 1, e_fulltextactual: 1 }
    json.mockResolvedValue({ response: { docs: [
      { ...r, id: 'EJ123456' }, { ...r, id: 'ED123456', e_fulltextauth: 0, publicationdate: '2021-00-00' },
      { ...r, id: 'ED345678', e_fulltextactual: 0 }, { ...r, id: '../../not-a-record' }
    ] } })
    const papers = await query('eric')
    expect(papers).toHaveLength(3)
    expect(papers[0]).toMatchObject({ source: 'eric', ericId: 'EJ123456', authors: ['Alex Lee'], abstract: 'An abstract.',
      year: 2022, publicationDate: '2022-04', venue: 'Journal', doi: '10.1234/example', openAccess: true,
      pdfUrls: ['https://files.eric.ed.gov/fulltext/EJ123456.pdf'] })
    expect(papers[1]).toMatchObject({ publicationDate: '2021', openAccess: false, pdfUrls: [] })
    expect(papers[2].pdfUrls).toEqual([])
    json.mockClear()
    await expect(query('eric', { openAccessOnly: true })).resolves.toEqual([papers[0]])
    expect(requested().get('search')).toContain('(computer AND science) AND peerreviewed:T AND publicationdateyear:[2020 TO 2024] AND e_fulltextactual:1 AND e_fulltextauth:1')
  })
})
