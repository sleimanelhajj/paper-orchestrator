import { describe, expect, it } from 'vitest'
import type { Article } from '../src/shared/research'
import type { InventoryItem, PaperInventory } from '../src/shared/inventory'
import { filterInventory, groupInventory, inventoryPage, type InventoryFilters } from '../src/renderer/src/components/inventory-model'

const paper = (id: string, projects: string[]): Article => ({
  id, title: 'Paper ' + id, authors: ['Reviewer ' + id], projects, abstract: 'Abstract', access: 'Full text',
  year: 2024, venue: 'Science', origin: 'web', addedAt: 100, starred: false, runs: []
})
const articles = [paper('A', ['first', 'second']), paper('B', ['second']), paper('C', ['third'])]
const item = (articleId: string, role: InventoryItem['role'], name = 'Encoder A'): InventoryItem => ({
  name, canonical: 'encoder-a', role, confidence: 'high', kind: 'encoder',
  evidence: [{ articleId, location: 'Page 14', text: 'We ' + role + ' Encoder A for our analysis.' }]
})
const record = (articleId: string, items: InventoryItem[]): PaperInventory => ({
  articleId, items, readPages: 14, totalPages: 14, status: 'full'
})
const all: InventoryFilters = { kind: '', query: '', role: '', shared: false }
const records = [
  record('A', [item('A', 'used'), item('A', 'tested'), { ...item('A', 'tested'), kind: 'dataset' as const }]),
  record('B', [item('B', 'introduced', 'Encoder-A')]),
  record('C', [{ ...item('C', 'trained'), name: 'Second encoder', canonical: 'second' }])
]

describe('research inventory lists', () => {
  it('counts each paper once across projects and roles and keeps distinct resource kinds separate', () => {
    const groups = groupInventory([...articles, articles[0]], records)
    expect(groups).toHaveLength(3)
    expect(groups[0].key).toBe('encoder:encoder-a')
    expect(groups[0].papers.map(p => p.article.id)).toEqual(['A', 'B'])
    expect(groups[0].papers[0].items.map(i => i.role)).toEqual(['used', 'tested'])
    expect(groups[0].aliases).toEqual(['Encoder-A'])
    expect(groups.find(g => g.key === 'dataset:encoder-a')?.papers).toHaveLength(1)
    const subset = groupInventory(articles.slice(0, 1), records)
    expect(subset[0].papers).toHaveLength(1)
  })
  it('discards stale or unsupported evidence and keeps exact passages for the correct paper', () => {
    const quote = { articleId: 'A', location: 'Page 14', text: '   Exact text. ' }
    const groups = groupInventory(articles, [
      { ...records[0], updatedAt: 1 },
      { ...record('A', [{ ...item('A', 'trained'), evidence: [quote, { ...quote, text: '   ' }, { ...quote, articleId: 'B' }] }]), updatedAt: 2 },
      { ...records[1], status: 'unavailable' },
      record('C', [item('A', 'used')])
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].papers).toHaveLength(1)
    expect(groups[0].papers[0].items[0].evidence).toEqual([quote])
    expect(inventoryPage('Page 14')).toBe(14)
    expect(inventoryPage('p. 2')).toBe(2)
    expect(inventoryPage('Abstract')).toBeUndefined()
    expect(inventoryPage('Page 0')).toBeUndefined()
  })
  it('finds newly introduced resources, shared usage and authors without hiding other supporting papers', () => {
    const groups = groupInventory(articles, records)
    const result = filterInventory(groups, { ...all, query: 'Encoder-A reviewer B', role: 'introduced', shared: true })
    expect(result).toHaveLength(1)
    expect(result[0].papers).toHaveLength(2)
    expect(filterInventory(groups, { ...all, kind: 'dataset', shared: true })).toHaveLength(0)
    expect(filterInventory(groups, { ...all, query: 'second', role: 'trained' })[0].key).toBe('encoder:second')
  })
})
