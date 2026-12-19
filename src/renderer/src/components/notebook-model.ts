import type { Passage } from '../../../shared/research'
import type { NoteSource } from '../../../shared/studio'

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
