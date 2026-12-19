import { afterEach, describe, expect, it, vi } from 'vitest'
import { scienceIndexes } from '../src/engine/indexes/science'
import { getJson } from '../src/engine/indexes/request'

vi.mock('../src/engine/indexes/request', () => ({ getJson: vi.fn() }))
const get = vi.mocked(getJson)
const options = { limit: 6, signal: new AbortController().signal }
const url = () => new URL(get.mock.calls[0][0])
const index = (id: string) => scienceIndexes.find(i => i.id === id)!
afterEach(() => vi.resetAllMocks())

describe('Science indexes', () => {
  it('DOAJ preserves the journal and DOI and separates publisher pages from explicit full-text PDFs', async () => {
    const bibjson = {
      title: 'Clouds &amp; climate', year: '2024', month: '2', abstract: '<p>Summary of findings.</p>',
      author: [{ name: 'Alia Smith' }], identifier: [{ type: 'issn', id: '1111' }, { type: 'doi', id: 'https://doi.org/10.1000/clouds' }],
      journal: { title: 'Atmospheric Science', volume: '23' },
      link: [
        { type: 'fulltext', url: 'http://journal.example/article' },
        { type: 'fulltext', url: 'https://journal.example/paper.pdf', content_type: 'application/pdf' },
        { type: 'supplement', url: 'https://journal.example/appendix.pdf', content_type: 'application/pdf' },
        { type: 'fulltext', url: 'file:///bad.pdf', content_type: 'application/pdf' }
      ]
    }
    get.mockResolvedValue({ results: [{ bibjson }, { bibjson: { ...bibjson, title: '' } }, {}] })
    const rows = await index('doaj').search('climate change', options)
    expect(url().hostname).toBe('doaj.org')
    expect(decodeURIComponent(url().pathname)).toContain('climate AND change')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ source: 'doaj', title: 'Clouds & climate', year: 2024, publicationDate: '2024-02',
      doi: '10.1000/clouds', authors: ['Alia Smith'], journal: 'Atmospheric Science', abstract: 'Summary of findings.',
      openAccess: true, pdfUrls: ['https://journal.example/paper.pdf'] })
    expect(rows[0].landingUrls).toContain('https://journal.example/article')
    expect(rows[0].landingUrls).not.toContain('https://journal.example/appendix.pdf')
  })

  it('PLOS skips corrections, retractions, malformed identifiers and undated records', async () => {
    const paper = { id: '10.1371/journal.pone.123', title_display: '<i>Study</i> title', author_display: ['Ada Lu'],
      journal: 'PLOS ONE', abstract: ['Abstract text.'], publication_date: '2024-06-14T00:00:00Z', article_type: 'Research Article' }
    get.mockResolvedValue({ response: { docs: [null, { ...paper, article_type: 'Correction' }, { ...paper, article_type: 'Retraction' },
      { ...paper, id: 'https://somewhere.example/not-a-doi' }, { ...paper, publication_date: null }, paper] } })
    const rows = await index('plos').search('Climate: change', options)
    expect(url().hostname).toBe('api.plos.org')
    expect(url().searchParams.get('fq')).toBe('doc_type:full')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ source: 'plos', doi: paper.id, title: 'Study title', year: 2024, publicationDate: '2024-06-14',
      abstract: 'Abstract text.', authors: ['Ada Lu'], journal: 'PLOS ONE', openAccess: true, landingUrls: ['https://doi.org/' + paper.id] })
  })

  it('OSTI recognizes only repository-hosted fulltext links and cleans affiliations', async () => {
    const paper = { title: 'Solar energy', publication_date: '2022-05-24', description: 'Findings', journal_name: 'Energy',
      doi: '10.4321/solar', authors: ['Doe, Jane [Institute]', 'Smith, Anne (ORCID:0000)'] }
    const active = 'https://www.osti.gov/servlets/purl/3001'
    get.mockResolvedValue([{ ...paper, links: [{ rel: 'fulltext', href: active }, { rel: 'related', href: 'https://www.osti.gov/servlets/purl/47' }] },
      { ...paper, title: 'Record only', links: [{ rel: 'fulltext', href: 'https://example.org/servlets/purl/10' }] }])
    const rows = await index('osti').search('solar energy', options)
    expect(url().hostname).toBe('www.osti.gov')
    expect(rows[0]).toMatchObject({ source: 'osti', abstract: 'Findings', authors: ['Jane Doe', 'Anne Smith'], openAccess: true, pdfUrls: [active] })
    expect(rows[1]).toMatchObject({ openAccess: false, pdfUrls: [] })
    expect(await index('osti').search('solar energy', { ...options, openAccessOnly: true })).toEqual([rows[0]])
  })

  it('INSPIRE uses article metadata and valid full texts, limiting the response to the requested count', async () => {
    const paper = {
      titles: [{ title: 'Particle physics' }], authors: [{ full_name: 'Patel, R.' }], citation_count: 42,
      publication_info: [{ year: 2021, journal_title: 'Journal of Physics' }], abstracts: [{ value: 'Experimental study.' }],
      dois: [{ value: '10.5555/particles' }], arxiv_eprints: [{ value: '2104.01234v2' }],
      documents: [
        { fulltext: false, url: 'https://inspirehep.net/files/abc' }, { fulltext: true, url: 'https://inspirehep.net/files/123abc' },
        { fulltext: true, url: 'https://unrelated.example/files/abc' }
      ]
    }
    get.mockResolvedValue({ hits: { hits: [{ metadata: paper },
      { metadata: { ...paper, arxiv_eprints: [{ value: '../foo' }], documents: [] } }] } })
    const rows = await index('inspire').search('particle physics', options)
    expect(url().hostname).toBe('inspirehep.net')
    expect(rows[0]).toMatchObject({ source: 'inspire', year: 2021, authors: ['R. Patel'], doi: '10.5555/particles',
      venue: 'Journal of Physics', citationCount: 42, pdfUrls: ['https://inspirehep.net/files/123abc', 'https://arxiv.org/pdf/2104.01234v2'] })
    expect(rows[1]).toMatchObject({ openAccess: false, pdfUrls: [] })
    expect(await index('inspire').search('particle physics', { ...options, limit: 1 })).toHaveLength(1)
  })

  it('NASA returns curated public records only and refuses drafts or unrelated citation PDFs', async () => {
    const download = { type: 'STI', draft: false, mimetype: 'application/pdf', links: { pdf: '/api/citations/120/downloads/120.pdf' } }
    const record = { id: 120, status: 'CURATED', distribution: 'PUBLIC', title: 'Solar winds',
      authorAffiliations: [{ meta: { author: { name: 'Clark, Eve' } } }], abstract: 'A short study.',
      publications: [{ publicationName: 'Research', publicationDate: '2017-03-01', doi: '10.1111/test' }],
      onlyAbstract: false, downloadsAvailable: true, downloads: [download] }
    get.mockResolvedValue({ results: [record, { ...record, status: 'DRAFT' }, { ...record, distribution: 'RESTRICTED' },
      { ...record, id: 121 }, { ...record, onlyAbstract: true }, { ...record, downloads: [{ ...download, draft: true }] }] })
    const rows = await index('nasa').search('solar winds', options)
    expect(url().hostname).toBe('ntrs.nasa.gov')
    expect(rows).toHaveLength(4)
    expect(rows[0]).toMatchObject({ source: 'nasa', title: 'Solar winds', venue: 'Research', doi: '10.1111/test', authors: ['Eve Clark'],
      openAccess: true, pdfUrls: ['https://ntrs.nasa.gov/api/citations/120/downloads/120.pdf'] })
    expect(rows.slice(1).every(r => !r.openAccess && !r.pdfUrls?.length)).toBe(true)
  })

  it('propagates cancellation and passes the request signal to all five services', async () => {
    for (const source of scienceIndexes) {
      get.mockRejectedValueOnce(new Error('cancelled'))
      await expect(source.search('study area', options)).rejects.toThrow('cancelled')
      expect(get).toHaveBeenLastCalledWith(expect.stringMatching(/^https:\/\//), options.signal)
    }
  })
})
