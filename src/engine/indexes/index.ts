import { INDEX_IDS, INDEX_NAMES, selectedIndexes } from '../../shared/indexes'
import { isPaperAllowed, searchOpenAlex, searchSemanticScholar, type ScholarPaper } from '../scholar'
import { academicIndexes } from './academic'
import { globalIndexes } from './global'
import { preprintIndexes } from './preprints'
import { scienceIndexes } from './science'
import type { IndexOptions, PaperIndex } from './types'

export const additionalIndexes = [...globalIndexes, ...preprintIndexes, ...academicIndexes, ...scienceIndexes]
const providers = new Map(additionalIndexes.map(x => [x.id, x]))
export interface SearchBatch {
  id: string
  name: string
  papers: ScholarPaper[]
  error?: string
}

// Search every selected collection on the first broad term. Rotate narrower queries
// across specialist collections. Concentrate a small custom selection on every term.
export function targets(ids: string[] | undefined, term: number, thorough: boolean): string[] {
  const chosen = selectedIndexes(ids)
  const active = INDEX_IDS.filter(id => chosen.includes(id))
  if (!term || active.length <= 3 || (term === 1 && thorough)) return active
  const general: string[] = active.filter(id => id === 's2' || id === 'openalex')
  const rest = active.filter(id => !general.includes(id))
  const n = Math.min(rest.length, thorough ? 3 : 2)
  const start = (term - (thorough ? 2 : 1)) * n
  return [...general, ...Array.from({ length: n }, (_, i) => rest[(start + i) % rest.length])]
}

/** Only short public keyword strings leave the app. Never forward provider credentials across services. */
export function keywordQuery(value: string): string {
  const q = value.trim().replace(/\s+/g, ' ')
  if (q.length > 220 || /[@\\]|https?:|file:|(?:^|\s)\/\w+\/|\.(?:pdf|txt|csv|docx?|md|xlsx?)\b/i.test(q)) return ''
  return /[\p{L}\p{N}]/u.test(q) ? q : ''
}

export async function searchIndex(id: string, term: string, opts: IndexOptions, key?: string): Promise<SearchBatch> {
  const query = keywordQuery(term)
  const name = INDEX_NAMES[id]
  const { signal } = opts
  signal.throwIfAborted()
  try {
    if (!query) throw new Error('Use a short keyword query without links or file names.')
    const index: PaperIndex | undefined = providers.get(id)
    // Pass only public options even when the caller holds provider credentials.
    const settings: IndexOptions = { limit: Math.min(opts.limit, 15), cutoff: opts.cutoff, fromYear: opts.fromYear,
      signal, openAccessOnly: opts.openAccessOnly }
    let hits: ScholarPaper[]
    if (id === 's2') hits = await searchSemanticScholar(query, { ...settings, limit: opts.limit, apiKey: key, quickFallback: true })
    else if (id === 'openalex') hits = await searchOpenAlex(query, { ...settings, limit: opts.limit, quickFallback: true })
    else if (index) hits = await index.search(query, settings)
    else throw new Error('Unknown search source')
    signal.throwIfAborted()
    const papers = hits.filter(p => p.title?.trim() && (!opts.openAccessOnly || p.openAccess) &&
      isPaperAllowed(p, opts.cutoff) && (!opts.fromYear || Number(p.publicationDate?.slice(0, 4) || p.year) >= opts.fromYear))
      .slice(0, opts.limit).map(p => ({ ...p, foundIn: [id] }))
    return { id, name, papers }
  } catch (err) {
    signal.throwIfAborted()
    const message = (err as Error)?.message || 'Search failed'
    return { id, name, papers: [], error: message.replace(/https?:\/\/\S+/g, 'service').slice(0, 140) }
  }
}

export function interleave(groups: ScholarPaper[][]): ScholarPaper[] {
  const all: ScholarPaper[] = []
  for (let i = 0; i < Math.max(0, ...groups.map(g => g.length)); i++) {
    for (const group of groups) if (group[i]) all.push(group[i])
  }
  return all
}
