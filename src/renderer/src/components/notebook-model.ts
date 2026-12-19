import type { Article, Claim, Passage } from '../../../shared/research'
import type { NoteSource } from '../../../shared/studio'
import { inventoryKinds, type PaperInventory } from '../../../shared/inventory'
import { groupInventory, type InventoryGroup } from './inventory-model'

export function sourceFor(passage: Passage): NoteSource {
  const page = /^page\s+(\d+)\b/i.exec(passage.location)
  return { articleId: passage.articleId, page: page ? Number(page[1]) : undefined, quote: passage.text }
}

type Box = { left: number; top: number; width: number; height: number }

/** Store bounds relative to the rendered PDF page, independent of screen scale and zoom. */
export function relativeRects(bounds: Box, rects: Box[]): NoteSource['rects'] {
  if (!(bounds.width > 0 && bounds.height > 0)) return []
  const result: NonNullable<NoteSource['rects']> = []
  for (const rect of rects) {
    const x = Math.max(0, (rect.left - bounds.left) / bounds.width)
    const y = Math.max(0, (rect.top - bounds.top) / bounds.height)
    const width = Math.min(1, (rect.left + rect.width - bounds.left) / bounds.width) - x
    const height = Math.min(1, (rect.top + rect.height - bounds.top) / bounds.height) - y
    if (width > 0 && height > 0) result.push({ x, y, width, height })
  }
  return result
}

/** Find literal selections in extracted text without interpreting any document markup. */
export function markedText(text: string, sources: NoteSource[]): { text: string; marked: boolean }[] {
  const ranges = sources.flatMap(({ quote }) => {
    if (!quote) return []
    const start = text.indexOf(quote)
    // Never guess at which occurrence was selected.
    return start < 0 || text.indexOf(quote, start + 1) !== -1 ? [] : [{ start, end: start + quote.length }]
  }).sort((a, b) => a.start - b.start)
  let cursor = 0
  const chunks: { text: string; marked: boolean }[] = []
  for (const { start, end } of ranges) {
    if (end <= cursor) continue
    if (start > cursor) chunks.push({ text: text.slice(cursor, start), marked: false })
    chunks.push({ text: text.slice(Math.max(start, cursor), end), marked: true })
    cursor = end
  }
  if (cursor < text.length) chunks.push({ text: text.slice(cursor), marked: false })
  return chunks
}

const stop = new Set(('about above across after against among analysis approach based before between case comparison ' +
  'different during effect effects first from into methods more paper research results review studies study that ' +
  'their these this through using what when which with without systematic model models data toward towards').split(' '))
const normalize = (text: string): string => text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')

/** Concepts are exact title terms, not model-inferred claims or semantic matches. */
function terms(title: string): Set<string> {
  const words = normalize(title).match(/[\p{L}\p{N}]+(?:[-‐][\p{L}\p{N}]+)*/gu) ?? []
  return new Set(words.filter(word => word.length > 3 && /\p{L}/u.test(word) && !stop.has(word)))
}

export interface RelatedPaper {
  article: Article
  authors: string[]
  terms: string[]
  citations: Claim[]
}

export function paperGraph(projectId: string, focus: Article, articles: Article[], claims: Claim[]) {
  const runs = new Set(focus.runs.filter(r => projectId === '*' || r.projectId === projectId).map(r => r.id))
  const citations = new Map<string, Claim[]>()
  for (const claim of claims) {
    if (!runs.has(claim.runId) || !claim.ids.includes(focus.id)) continue
    for (const id of new Set(claim.ids)) {
      if (!citations.has(id)) citations.set(id, [])
      citations.get(id)!.push(claim)
    }
  }
  const authors = [...new Set(focus.authors.map(a => a.trim()).filter(Boolean))]
  const concepts = [...terms(focus.title)]
  const related: RelatedPaper[] = []
  for (const article of articles) {
    if (article.id === focus.id || (projectId !== '*' && !article.projects.includes(projectId))) continue
    const names = new Set(article.authors.map(normalize))
    const words = terms(article.title)
    const links = {
      article, authors: authors.filter(a => names.has(normalize(a))),
      terms: concepts.filter(term => words.has(term)), citations: citations.get(article.id) ?? []
    }
    if (links.authors.length || links.terms.length || links.citations.length) related.push(links)
  }
  related.sort((a, b) => b.citations.length - a.citations.length || b.authors.length - a.authors.length ||
    b.terms.length - a.terms.length || a.article.title.localeCompare(b.article.title))
  return { authors, concepts, related }
}

/** The inventory and graph share resource identities, across the library or within a chosen project. */
export function inventoryGraph(projectId: string, articles: Article[], inventories: PaperInventory[]): InventoryGroup[] {
  const order = Object.keys(inventoryKinds)
  const project = projectId === '*' ? articles : articles.filter(a => a.projects.includes(projectId))
  return groupInventory(project, inventories).sort((a, b) => b.papers.length - a.papers.length ||
    order.indexOf(a.kind) - order.indexOf(b.kind) || a.name.localeCompare(b.name))
}
