import { inventoryKinds, type InventoryItem, type InventoryKind, type PaperInventory } from '../../../shared/inventory'
import type { Article } from '../../../shared/research'

export interface InventoryGroup {
  key: string
  kind: InventoryKind
  name: string
  aliases: string[]
  papers: { article: Article; record: PaperInventory; items: InventoryItem[] }[]
}

export function inventoryRecords(inventories: PaperInventory[]): Map<string, PaperInventory> {
  const records = new Map<string, PaperInventory>()
  for (const record of inventories) {
    const prior = records.get(record.articleId)
    if (!prior || (record.updatedAt ?? 0) >= (prior.updatedAt ?? 0)) records.set(record.articleId, record)
  }
  return records
}

/** Shared by the inventory and graph. Multiple roles or excerpts in a single
 * paper do not count as multiple papers. Never infer usage from a name alone. */
export function groupInventory(articles: Article[], inventories: PaperInventory[]): InventoryGroup[] {
  const records = inventoryRecords(inventories)
  const groups = new Map<string, InventoryGroup>()
  for (const article of articles) {
    const record = records.get(article.id)
    if (!record || record.status === 'unavailable') continue
    records.delete(article.id)
    const perPaper = new Map<string, InventoryItem[]>()
    for (const item of record.items) {
      if (!Object.hasOwn(inventoryKinds, item.kind) || !item.canonical.trim() || !item.name.trim()) continue
      const evidence = item.evidence.filter(e => e.articleId === article.id && e.text.trim())
      if (!evidence.length) continue
      const key = item.kind + ':' + item.canonical
      const name = item.name.trim()
      let group = groups.get(key)
      if (!group) {
        group = { key, kind: item.kind, name, aliases: [], papers: [] }
        groups.set(key, group)
      }
      if (name !== group.name && !group.aliases.includes(name)) group.aliases.push(name)
      let items = perPaper.get(key)
      if (!items) {
        items = []
        perPaper.set(key, items)
        group.papers.push({ article, record, items })
      }
      items.push({ ...item, evidence })
    }
  }
  return [...groups.values()].sort((a, b) => b.papers.length - a.papers.length || a.name.localeCompare(b.name))
}

export interface InventoryFilters {
  kind: InventoryKind | ''
  role: InventoryItem['role'] | ''
  query: string
  shared: boolean
}

export function filterInventory(groups: InventoryGroup[], { kind, role, query, shared }: InventoryFilters): InventoryGroup[] {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  return groups.filter(group => {
    if (kind && group.kind !== kind) return false
    if (shared && group.papers.length < 2) return false
    if (role && !group.papers.some(p => p.items.some(i => i.role === role))) return false
    if (!terms.length) return true
    const text = [group.name, ...group.aliases, group.key, inventoryKinds[group.kind],
      ...group.papers.flatMap(({ article }) => [article.title, article.doi, ...article.authors])].join(' ').toLowerCase()
    return terms.every(t => text.includes(t))
  })
}

export function inventoryPage(location: string): number | undefined {
  const match = /^(?:page|p\.)\s*(\d+)\b/i.exec(location.trim())
  const page = Number(match?.[1])
  return Number.isSafeInteger(page) && page > 0 ? page : undefined
}
