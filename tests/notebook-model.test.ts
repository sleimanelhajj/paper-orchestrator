import { describe, expect, it } from 'vitest'
import type { Article } from '../src/shared/research'
import type { PaperInventory } from '../src/shared/inventory'
import { inventoryGraph, markedText, paperGraph, relativeRects, sourceFor } from '../src/renderer/src/components/notebook-model'

describe('reader and knowledge graph', () => {
  it('stores page-relative highlights even when a selection touches the page edge', () => {
    const bounds = { left: 100, top: 60, width: 400, height: 200 }
    expect(relativeRects(bounds, [
      { left: 60, top: 110, width: 140, height: 50 },
      { left: 90, top: 280, width: 200, height: 50 }
    ])).toEqual([{ x: 0, y: .25, width: .25, height: .25 }])
    expect(sourceFor({ articleId: 'a', location: 'Page 3', text: 'Text' })).toEqual({ articleId: 'a', page: 3, quote: 'Text' })
    expect(sourceFor({ articleId: 'a', location: 'Abstract', text: 'Text' }).page).toBeUndefined()
  })
  it('does not duplicate or discard text when highlights intersect', () => {
    const text = 'hello x yz test hello'
    const chunks = markedText(text, ['x yz', 'yz test', 'hello'].map(quote => ({ quote, articleId: 'a' })))
    expect(chunks.map(c => c.text).join('')).toEqual(text)
    expect(chunks.filter(c => c.marked).map(c => c.text).join('')).toBe('x yz test')
  })
  it('links shared authors, exact title terms and co-citations only in this project', () => {
    const focus: Article = { id: 'a', title: 'Cellular networks', authors: ['A. Smith'], year: 2022, venue: '', abstract: '',
      access: 'Missing', origin: 'web', projects: ['p'], starred: false, addedAt: 1, runs: [{ projectId: 'p', id: 'own', title: 'Study' }] }
    const related = { ...focus, id: 'b', title: 'Neural networks', authors: ['a. smith'] }
    const co = { ...focus, id: 'c', title: 'Vision', authors: [] }
    const graph = paperGraph('p', focus, [focus, related, co, { ...focus, id: 'd', projects: ['outside'] }], [
      { text: 'shared', runId: 'own', ids: ['a', 'c', 'd'] },
      { text: 'foreign', runId: 'other', ids: ['a', 'b'] }
    ])
    expect(graph.related.map(link => link.article.id)).toEqual(['c', 'b'])
    expect(graph.related[0].citations.map(c => c.text)).toEqual(['shared'])
    expect(graph.related[1]).toMatchObject({ authors: ['A. Smith'], terms: ['networks'], citations: [] })
  })

  it('links distinct papers across the whole library by resource type and identity, with their own evidence', () => {
    const articles = ['a', 'b'].map(id => ({ id, projects: [id], title: id })) as Article[]
    const records: PaperInventory[] = articles.map(({ id }) => ({
      articleId: id, status: 'full', totalPages: 3, readPages: 3,
      items: [{
        kind: 'encoder', canonical: 'sample', name: id === 'a' ? 'Sample' : 'SAMPLE',
        role: id === 'a' ? 'introduced' : 'used', confidence: 'high',
        evidence: [{ articleId: id, location: 'Page 2', text: 'Evidence from ' + id }]
      }]
    }))
    const encoder = records[0].items[0]
    records[0].items.push({ ...encoder, role: 'tested' }, { ...encoder, kind: 'dataset' })
    records[1].items.push({ ...encoder, kind: 'dataset' })
    const all = inventoryGraph('*', articles, records)
    expect(all.map(g => [g.key, g.papers.length])).toEqual([['encoder:sample', 2], ['dataset:sample', 1]])
    expect(all[0].papers.map(p => p.items.map(i => i.role))).toEqual([['introduced', 'tested'], ['used']])
    expect(all[0].papers[1].items[0].evidence[0].text).toBe('Evidence from b')
    expect(inventoryGraph('b', articles, records).map(g => [g.key, g.papers.length])).toEqual([['encoder:sample', 1]])
  })
})
