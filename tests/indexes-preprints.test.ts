import { beforeEach, describe, expect, it, vi } from 'vitest'
import { preprintIndexes } from '../src/engine/indexes/preprints'
import { getJson, getText } from '../src/engine/indexes/request'

vi.mock('../src/engine/indexes/request', () => ({ getJson: vi.fn(), getText: vi.fn() }))
const json = vi.mocked(getJson)
const text = vi.mocked(getText)
const signal = new AbortController().signal
const options = { signal, limit: 8, fromYear: 2020, cutoff: '2024-02' }
const index = (id: string) => preprintIndexes.find(item => item.id === id)!
beforeEach(() => vi.resetAllMocks())

describe('dblp publications', () => {
  const info = { title: 'Library indexing', authors: { author: [{ text: 'First 0001' }, { text: 'Second' }] },
    year: '2022', venue: 'CoRR', doi: '10.48550/ARXIV.2204.12345', ee: 'https://doi.org/10.48550/arXiv.2204.12345', access: 'open' }
  it('resolves explicit arXiv identifiers only on open records and keeps missing abstracts empty', async () => {
    json.mockResolvedValue({ result: { hits: { hit: [{ info }, { info: { ...info, access: 'closed', doi: '10.48550/ARXIV.2204.54321' } }] } } })
    const papers = await index('dblp').search('library index', options)
    expect(papers[0]).toMatchObject({ source: 'dblp', title: info.title, authors: ['First', 'Second'], arxivId: '2204.12345',
      pdfUrls: ['https://arxiv.org/pdf/2204.12345'], abstract: '', year: 2022, openAccess: true })
    expect(papers[1]).toMatchObject({ openAccess: false, pdfUrls: [], landingUrls: [] })
    expect(json.mock.calls[0][0]).toBe('https://api.dblp.org/v1/search/publ/api?q=library+index&h=16&format=json')
  })

  it('handles single authors and edition-only records while checking access and URLs', async () => {
    const only = { ...info, authors: { author: { text: 'Author' } }, doi: undefined, ee: 'https://doi.org/10.1234/library' }
    json.mockResolvedValue({ result: { hits: { hit: [{ info: only }, { info: { ...info, access: 'closed' } },
      { info: { ...info, doi: '10.1234/example', ee: 'https://user:pass@books.example' } }] } } })
    const papers = await index('dblp').search('library', { ...options, openAccessOnly: true })
    expect(papers).toHaveLength(2)
    expect(papers[0]).toMatchObject({ authors: ['Author'], doi: '10.1234/library', pdfUrls: [], landingUrls: [only.ee] })
    expect(papers[1].landingUrls).toEqual([])
    json.mockResolvedValue({ result: { hits: { '@total': '0' } } })
    expect(await index('dblp').search('library', options)).toEqual([])
  })
})

describe('arXiv Atom', () => {
  const entry = `<entry>
    <id>http://arxiv.org/abs/2204.12345v2</id>
    <title> Books &amp;
      references </title>
    <summary><![CDATA[A < B]]></summary>
    <author><name>A Author</name></author><author><name>B Author</name></author>
    <published>2022-04-16T14:00:00Z</published><updated>2024-01-01T12:00:00Z</updated>
    <arxiv:doi>https://doi.org/10.1234/example</arxiv:doi>
    <link href="http://arxiv.org/pdf/2204.12345v2" title="pdf"/>
    <link href="https://arxiv.org/pdf/2299.12345" title="pdf"/>
    <link href="https://example.org/download.pdf" type="application/pdf"/>
  </entry>`
  it('parses a versioned record, dates by publication, discards duplicate and mismatched links', async () => {
    text.mockResolvedValue('<feed><title>Search</title>' + entry + entry + '</feed>')
    const results = await index('arxiv').search('book "references"', options)
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({
      source: 'arxiv', title: 'Books & references', authors: ['A Author', 'B Author'], abstract: 'A < B',
      arxivId: '2204.12345v2', doi: '10.1234/example', publicationDate: '2022-04-16', year: 2022,
      openAccess: true, pdfUrls: ['https://arxiv.org/pdf/2204.12345v2']
    })
    const [url, passedSignal] = text.mock.calls[0]
    expect(passedSignal).toBe(signal)
    expect(new URL(url).searchParams.get('search_query')).toBe('all:"book" AND all:"references" AND submittedDate:[202001010000 TO 202402292359]')
  })

  it('does not manufacture PDFs or include withdrawn records or records past the cutoff', async () => {
    const noLink = entry.replace(/<link[^>]+>/g, '')
    const withdrawn = entry.replace('</entry>', '<arxiv:comment>This work has been withdrawn.</arxiv:comment></entry>')
    text.mockResolvedValue('<feed>' + withdrawn + entry.replace('2022-04-16', '2024-03-01') + noLink + '</feed>')
    const result = await index('arxiv').search('books', options)
    expect(result).toHaveLength(1)
    expect(result[0].pdfUrls).toEqual([])
  })

  it('recognizes provider errors instead of silently returning empty results', async () => {
    text.mockResolvedValue('<feed><entry><id>http://arxiv.org/api/errors#bad_query</id></entry></feed>')
    await expect(index('arxiv').search('book', options)).rejects.toThrow(/query/)
    text.mockResolvedValue('<html>Not an Atom feed</html>')
    await expect(index('arxiv').search('book', options)).rejects.toThrow(/feed/)
  })
})

describe('OpenReview public forum notes', () => {
  const content = { title: { value: 'Library study' }, abstract: { value: 'A study.' }, authors: { value: ['Author'] },
    venue: { value: 'Example 2023 Poster' }, pdf: { value: '/pdf/' + 'a'.repeat(40) + '.pdf' } }
  const note = { id: 'example-id', forum: 'example-id', readers: ['everyone'], pdate: Date.UTC(2023, 4, 1),
    invitations: ['Example.org/2023/Conference/-/Submission'], content }

  it('requires public original submissions or published papers and excludes deleted, withdrawn and rejected records', async () => {
    const bad = [{ forum: 'other' }, { readers: ['private'] }, { ddate: 12345 }, { replyto: 'parent' },
      { pdate: null, invitations: ['Conference/-/Comment'], cdate: note.pdate },
      { content: { ...content, venue: { value: 'Desk Rejected Submission' } } },
      { content: { ...content, venueid: { value: 'Example/Withdrawn_Submission' } } }]
    json.mockResolvedValue({ notes: [...bad.map((changes, i) => ({ ...note, ...changes,
      content: { ...(changes.content ?? content), title: { value: 'Excluded ' + i } } })), note] })
    const results = await index('openreview').search('library', options)
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ source: 'openreview', publicationDate: '2023-05-01', year: 2023,
      authors: ['Author'], title: 'Library study', openAccess: true, pdfUrls: ['https://api2.openreview.net/pdf?id=example-id'] })
    expect(new URL(json.mock.calls[0][0]).searchParams.get('source')).toBe('forum')
  })

  it('dates public submissions by first public access and respects field-level restrictions and non-open links', async () => {
    const restricted = { ...note, pdate: null, odate: Date.UTC(2022, 9, 1), content: { ...content,
      venue: { value: 'Submitted to Example' }, pdf: { ...content.pdf, readers: ['Authors'] } } }
    const publisher = { ...note, content: { ...content, title: { value: 'Publisher example' },
      pdf: { value: 'https://publisher.example/article.pdf' }, html: { value: 'https://doi.org/10.1234/record' } } }
    const archive = { ...note, content: { ...content, title: { value: 'Archive version' }, pdf: { value: 'http://arxiv.org/pdf/2204.12345v2.pdf' } } }
    json.mockResolvedValue({ notes: [restricted, publisher, archive] })
    const results = await index('openreview').search('library', options)
    expect(results[0]).toMatchObject({ openAccess: false, pdfUrls: [], publicationDate: '2022-10-01' })
    expect(results[1]).toMatchObject({ openAccess: false, pdfUrls: [], doi: '10.1234/record' })
    expect(await index('openreview').search('library', { ...options, openAccessOnly: true })).toEqual([results[2]])
    expect(results[2].arxivId).toBe('2204.12345v2')
  })
})

describe('HAL repository', () => {
  const doc = { title_s: ['Indexed study', 'Translated title'], abstract_s: ['Summary'], authFullName_s: ['First', 'Second'],
    publicationDate_s: '2024-02', halId_s: 'hal-01234567', doiId_s: '10.1234/hal',
    uri_s: 'https://inria.hal.science/hal-01234567v1', fileMain_s: 'https://inria.hal.science/hal-01234567/document',
    conferenceTitle_s: 'Annual Conference', openAccess_bool: true }

  it('uses HAL access flags, applies year and month filters and preserves partial dates', async () => {
    json.mockResolvedValue({ response: { docs: [
      { ...doc, publicationDate_s: '2018' }, { ...doc, publicationDate_s: '2024-03' }, { ...doc, openAccess_bool: false }, doc
    ] } })
    const results = await index('hal').search('indexing', { ...options, openAccessOnly: true })
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ source: 'hal', title: 'Indexed study', abstract: 'Summary', authors: ['First', 'Second'],
      publicationDate: '2024-02', venue: 'Annual Conference', year: 2024, openAccess: true, pdfUrls: [doc.fileMain_s], landingUrls: [doc.uri_s] })
    const params = new URL(json.mock.calls[0][0]).searchParams
    expect(params.getAll('fq')).toEqual(['openAccess_bool:true', 'publicationDateY_i:[2020 TO 2024]'])
  })

  it('ignores untrusted URLs, wrong-record links and closed documents with file metadata', async () => {
    json.mockResolvedValue({ response: { docs: [{ ...doc, openAccess_bool: false },
      { ...doc, doiId_s: '10.1234/other', uri_s: 'https://hal.science.example/hal-01234567', fileMain_s: 'https://hal.science/hal-00000001/document' }] } })
    const results = await index('hal').search('library', options)
    expect(results.map(p => p.pdfUrls)).toEqual([[], []])
    expect(results.map(p => p.landingUrls)).toEqual([[], []])
  })
})
