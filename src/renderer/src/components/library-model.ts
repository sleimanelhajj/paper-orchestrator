import type { Article } from '../../../shared/research'

export type Scope = 'all' | 'full' | 'needs' | 'starred'
export type Order = 'recent' | 'published' | 'title'

/** Only open local, absolute document paths supplied by the library. */
export function documentPath(file?: string): string | undefined {
  if (!file || !/^(?:[a-z]:[\\/]|\/(?!\/))/i.test(file) || !/\.(pdf|txt)$/i.test(file)) return
  if (/[\x00-\x1f:]|(?:^|[\\/])\.\.(?:[\\/]|$)/.test(file.replace(/^[a-z]:/i, ''))) return
  return file
}

const normal = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export function searchArticles(articles: Article[], projectId: string, query: string): Article[] {
  const words = normal(query).split(' ').filter(Boolean)
  if (!words.length) return articles
  return articles.filter(a => {
    const runs = a.runs.filter(r => r.projectId === projectId).map(r => r.title)
    const index = normal([a.title, a.displayTitle, a.doi, ...a.authors, a.venue, a.year, ...runs].join(' '))
    return words.every(w => index.includes(w))
  })
}

export function inScope(a: Article, scope: Scope): boolean {
  if (scope === 'all') return true
  if (scope === 'starred') return a.starred
  const full = a.access === 'Full text' && !!documentPath(a.file)
  return scope === 'full' ? full : !full
}

export function sortedArticles(articles: Article[], scope: Scope, order: Order): Article[] {
  return articles.filter(a => inScope(a, scope)).sort((a, b) => {
    const diff = order === 'published' ? (b.year ?? 0) - (a.year ?? 0) : order === 'recent' ? b.addedAt - a.addedAt : 0
    return diff || (a.displayTitle || a.title).localeCompare(b.displayTitle || b.title, undefined, { sensitivity: 'base', numeric: true })
  })
}

/** Keep first, last and the current page visible, even in very large libraries. */
export function pageNumbers(current: number, total: number): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  if (current <= 4) return [1, 2, 3, 4, 5, null, total]
  if (current >= total - 3) return [1, null, total - 4, total - 3, total - 2, total - 1, total]
  return [1, null, current - 1, current, current + 1, null, total]
}
