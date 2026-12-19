import { describe, it, expect, vi, afterEach } from 'vitest'
import { additionalIndexes, keywordQuery, searchIndex, targets } from '../src/engine/indexes'
import { INDEX_IDS, selectedIndexes } from '../src/shared/indexes'
import { preprintCopy, preprintText, plosPdf } from '../src/engine/preprint'
import { checkSources } from '../src/engine/evidence'
import { withAccess, type ScholarPaper } from '../src/engine/scholar'

const paper: ScholarPaper = {
  title: 'Example paper', authors: [], abstract: 'Example', year: 2025, venue: 'bioRxiv',
  doi: '10.1101/2025.05.04.651880', source: 'europepmc', citationCount: 0
}
const signal = new AbortController().signal
afterEach(() => vi.restoreAllMocks())

describe('Search sources', () => {
  it('keeps UI settings in sync with every provider and rotates narrower queries', () => {
    const ids = ['s2','openalex', ...additionalIndexes.map(x => x.id)]
    expect(ids.sort()).toEqual([...INDEX_IDS].sort())
    expect(targets(undefined, 0, true)).toEqual(INDEX_IDS)
    expect(targets(undefined, 0, false)).toEqual(INDEX_IDS)
    expect(targets(['medrxiv','biorxiv'], 6, false)).toEqual(['biorxiv','medrxiv'])
    const used = new Set(Array.from({length: 6}, (_,i) => targets(undefined, i + 2, true)).flat())
    expect(used.size).toBe(ids.length)
    expect(() => selectedIndexes([])).toThrow()
    expect(() => checkSources({ indexes: ['not-a-service'] })).toThrow()
    expect(checkSources({ indexes: ['eric','eric'] }).indexes).toEqual(['eric'])
  })
  it('keeps addresses and file paths out of keyword queries', () => {
    for (const q of ['test@ex.org', 'file:///notes', 'D:\\private', 'results.csv', 'https://test.edu/notes', '']) {
      expect(keywordQuery(q)).toBe('')
    }
    expect(keywordQuery('  forest   restoration ')).toBe('forest restoration')
  })
  it('isolates errors and credentials, filters dates, and preserves provenance', async () => {
    const a = additionalIndexes.find(x => x.id === 'biorxiv')!
    const b = additionalIndexes.find(x => x.id === 'medrxiv')!
    const mock = vi.spyOn(a, 'search').mockResolvedValue([paper, { ...paper, year: 2026 }])
    vi.spyOn(b, 'search').mockRejectedValue(new Error('HTTP 503'))
    const results = await Promise.all([a,b].map(i => searchIndex(i.id, 'example', {limit:10, signal, cutoff:'2025-10'}, 's2-key')))
    expect(JSON.stringify(mock.mock.calls)).not.toContain('s2-key')
    expect(results[0].papers).toHaveLength(1)
    expect(results[1].error).toBe('HTTP 503')
    expect(withAccess(results[0].papers[0], { ...paper, foundIn:['pubmed'] }).foundIn).toEqual(['biorxiv','pubmed'])
    expect((await searchIndex(a.id, 'example', {limit:3, signal, openAccessOnly:true})).papers).toEqual([])
    await expect(searchIndex(a.id, 'example', {limit:3, signal:AbortSignal.abort()})).rejects.toThrow()
  })
})
describe('Public preprint files', () => {
  const record = { version:'1', doi:paper.doi, server:'bioRxiv', type:'new results',
    jatsxml:'https://www.biorxiv.org/content/early/2025/05/05/2025.05.04.651880.source.xml' }
  it('uses a matching version, server, DOI and official XML path', async () => {
    const load = vi.fn(async () => ({ collection: [record] }))
    expect(await preprintCopy(paper,signal,load)).toEqual({ archive:'bioRxiv', xml:record.jatsxml,
      pdf:'https://www.biorxiv.org/content/10.1101/2025.05.04.651880v1.full.pdf' })
    for (const fields of [{server:'medRxiv'},{doi:'10.1101/01'},{jatsxml:'https://example.org/a.xml'},{type:'withdrawn'}]) {
      expect(await preprintCopy(paper, signal, async () => ({collection:[{...record,...fields}]}))).toBeUndefined()
    }
    expect(await preprintCopy({...paper,doi:'10.1234/unknown'}, signal, load)).toBeUndefined()
    expect(load).toHaveBeenCalledOnce()
    expect(plosPdf('10.1371/journal.pone.0314036')).toContain('journals.plos.org/plosone/')
    expect(plosPdf('10.1371/journal.pone.0314036?other')).toBeUndefined()
  })
  it('checks identifiers before saving text, excludes back matter and rejects partial responses', () => {
    const xml = '<article><front><article-id pub-id-type="doi">' + paper.doi + '</article-id></front>' +
      '<body><sec><title>Results</title><p>' + 'Text and figures. '.repeat(130) + '</p></sec></body><back>Ignore</back></article>'
    expect(preprintText(xml, paper.doi!)).toContain('Results')
    expect(preprintText(xml, paper.doi!)).not.toContain('Ignore')
    expect(() => preprintText(xml, '10.1101/wrong')).toThrow()
    expect(() => preprintText(xml.split('</body>')[0], paper.doi!)).toThrow()
    expect(() => preprintText(xml.replace('article>', 'article article-type="retraction">'), paper.doi!)).toThrow()
  })
})
