import type { ReviewSection } from './review-report'
import type { Document, Study } from '../evidence'
import type { PdfText } from '../pdf'
import { canonicalDoi, type ScholarPaper } from '../scholar'
import { rankPassages } from '../insights'

export interface ReviewPassage { location: string; text: string }
export interface ReviewSupport { source: number; location: string; quote: string }

export const clean = (s: unknown): string => typeof s === 'string' ? s.replace(/\s+/gu, ' ').trim() : ''

// Only trust a unique explicit identifier in the front matter. A paper often
// contains hundreds of other people's DOIs in its text and bibliography.
function header(pdf: PdfText): string {
  return clean(pdf.pages[0]).split(/\b(?:abstract|introduction|references|bibliography|methods|discussion)\b/i)[0].slice(0, 1600)
}

export function headerDoi(pdf: PdfText): string | undefined {
  const matches = header(pdf).matchAll(/(?:\bdoi\s*[:=]\s*|(?:https?:\/\/)?(?:dx\.)?doi\.org\/)(10\.\d{4,9}\/[^\s"'<>]+)/gi)
  const ids = new Set<string>()
  for (const m of matches) {
    let ref = m[1].replace(/[.,;:\]]+$/g, '')
    if (ref.endsWith(')') && !ref.includes('(')) ref = ref.slice(0,-1)
    const id = canonicalDoi(ref)?.toLowerCase()
    if (id && /^10\.\d{4,9}\/[-._;()/:a-z0-9+]{1,160}$/.test(id)) ids.add(id)
  }
  return ids.size === 1 ? [...ids][0] : undefined
}

export function matchesDownloadedPaper(paper: ScholarPaper, pdf: PdfText): boolean {
  const first = header(pdf)
  const id = headerDoi(pdf)
  const expected = canonicalDoi(paper.doi)?.toLowerCase()
  const arxiv = first.match(/\barxiv:\s*(\d{4}\.\d{4,5})/i)?.[1]
  if (arxiv && paper.arxivId && arxiv !== paper.arxivId.replace(/v\d+$/i,'')) return false
  if (expected && id === expected) return true
  // A preprint and its published version can carry different identifiers.
  const words = (s: string) => new Set(s.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])
  const wanted = words(paper.title)
  const found = words(first + ' ' + pdf.title)
  const overlap = [...wanted].filter(w => found.has(w)).length
  if (expected && id && id !== expected &&
    !(wanted.size >= 4 && overlap / wanted.size >= 0.8 && /10\.(?:1101|48550)\//.test(id))) return false
  return !(wanted.size >= 5 && words(pdf.title).size >= 5 && found.size >= 15 && overlap === 0)
}

// Reading notes help choose windows. Only actual source text is citable.
export function reviewPassages(doc: Document, question: string, notes = ''): ReviewPassage[] {
  const plain = doc.file.endsWith('.txt')
  const pages = []
  for (const [i, raw] of doc.text.pages.entries()) {
    // Bibliography titles can score above the paper's own findings. Keep the
    // prose before a clearly marked list of references.
    const end = raw.search(/(?:^|\n|\.\s+)\s*(?:\d+\.?\s+)?(?:references|bibliography|literature cited)\s*(?=\n|$|\[\d+\]|\d+\.\s)/i)
    const text = end === -1 ? raw : raw.slice(0, end + (raw[end] === '.' ? 1 : 0))
    pages.push({ articleId: '', text, location: plain ? 'Article text' : 'Page ' + (i + 1) })
    if (end !== -1) break
  }
  const ranked = rankPassages(pages, question.slice(0, 5000) + ' ' + notes.slice(0, 2200), 6)
  return ranked.map(({ location, text }) => ({ location, text }))
}

export function originalPassages(study: Study, limit: number): ReviewPassage[] {
  const passages = (study.passages ?? []).slice(0, limit).filter(p =>
    /^(?:Page [1-9]\d*|Article text)$/.test(p.location) && clean(p.text).length >= 12)
  const abstract = clean(study.paper.abstract)
  if (abstract.length >= 12) passages.push({ location: 'Abstract', text: abstract.slice(0, passages.length ? 950 : 3000) })
  return passages
}

type Source = { passages: ReviewPassage[] }

// A citation number, an author-year attribution or a link in model prose would
// bypass the numbered source list. Generate all such references in the renderer.
function strayCitation(s: string): boolean {
  return /\[(?:\s*\d[\d,;\s–-]*|[^\]]*?\b(?:19|20)\d{2}[a-z]?)\]|\\(?:[a-z]*cite\w*)\s*[{[]|https?:\/\/|(?:doi\s*:\s*)?\b10\.\d{4,9}\/\S+|\([^)]{0,90}\b(?:19|20)\d{2}[a-z]?\s*(?:;[^)]*)?\)|\bet al\.\s*(?:,?\s*\d{4})?/iu.test(s)
}

function checkedSupport(value: unknown, ids: number[], sources: Source[]): ReviewSupport[] | undefined {
  if (!Array.isArray(value) || !value.length) return
  const found: ReviewSupport[] = []
  for (const entry of value) {
    const id = entry?.source
    const quote = clean(entry?.quote)
    if (!ids.includes(id) || quote.length < 12 || quote.length > 560) return
    const passage = sources[id - 1]?.passages.find(p => clean(p.text).includes(quote))
    if (!passage) return
    if (!found.some(ref => ref.source === id && ref.quote === quote))
      found.push({ source: id, location: passage.location, quote })
  }
  if (ids.every(id => found.some(r => r.source === id))) return found
}

function backedNumbers(text: string, support: ReviewSupport[]): boolean {
  // Prevent a plausible-looking result from being attributed to a passage
  // reporting a different value. Leave years, counts and study names alone.
  const values = text.match(/(?<![\p{L}\d.])\d+(?:[.,]\d+)?\s*%|\b\d+\.\d+\b/gu) ?? []
  return values.every(v => support.some(r =>
    (r.quote.match(/(?<![\p{L}\d.])\d+(?:[.,]\d+)?\s*%|\b\d+\.\d+\b/gu) ?? [])
      .some(q => q.replace(/\s/g, '') === v.replace(/\s/g, ''))))
}

/** Recheck even private checkpoint drafts. Never trust a model-provided page or
 * silently assign a citation to a different article when the quote mismatches. */
export function checkDraft(data: unknown, sources: Source[]): { sections: ReviewSection[]; rejected: number } {
  const { sections } = (data ?? {}) as { sections?: unknown }
  const out: ReviewSection[] = []
  let rejected = 0
  if (Array.isArray(sections)) for (const s of sections) {
    const heading = clean(s?.heading)
    if (!Array.isArray(s?.paragraphs) || !heading || strayCitation(heading) ||
      /^(?:references|bibliography|works cited|additional reading|search record)$/i.test(heading)) { rejected++; continue }
    const paragraphs: ReviewSection['paragraphs'] = []
    for (const p of s.paragraphs) {
      const text = clean(p?.text)
      const ids = Array.isArray(p?.sources) ? [...new Set<number>(p.sources)] : []
      if (!text || strayCitation(text) || !ids.length || ids.some(id => !Number.isInteger(id) || id < 1 || id > sources.length)) {
        rejected++
        continue
      }
      const support = checkedSupport(p.support, ids, sources)
      if (!support || !backedNumbers(text, support)) { rejected++; continue }
      paragraphs.push({ text, sources: ids, support })
    }
    if (paragraphs.length) out.push({ heading, paragraphs })
  }
  return { sections: out, rejected }
}

// Search ranks are internal. Number the final bibliography once, by first use,
// including any reordering or removals made during the last evidence check.
export function orderCitations<T extends { id: number }>(sections: ReviewSection[], sources: T[]) {
  const ids = new Set(sections.flatMap(s => s.paragraphs.flatMap(p => p.sources)))
  const count = ids.size
  for (const source of sources) ids.add(source.id)
  const order = [...ids]
  const index = new Map(order.map((id, i) => [id, i + 1]))
  const sourceById = new Map(sources.map(s => [s.id, s]))
  const ordered = order.map((id, i) => ({ ...sourceById.get(id)!, id: i + 1 }))
  return { count, sources: ordered, sections: sections.map(s => ({
    heading: s.heading, paragraphs: s.paragraphs.map(p => ({
      text: p.text, sources: p.sources.map(id => index.get(id)!),
      support: p.support.map(ref => ({ ...ref, source: index.get(ref.source)! }))
    }))
  })) }
}
