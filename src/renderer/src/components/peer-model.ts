import type { Assessment, Draft, Opinion, ReviewFinding } from '../../../shared/peer'

export const pasteLimit = 160000
export const verdictLabel: Record<Assessment, string> = {
  close: 'Possible close match', partial: 'Partial overlap', distinct: 'Different contribution', unclear: 'Overlap unclear'
}

export function validSearch(term: string): boolean {
  const query = term.trim()
  return query.length <= 120 && query.split(/\s+/).length <= 12 && /[\p{L}\p{N}]/u.test(query) &&
    !/[@\\]|https?:|file:|(?:^|\s)\/\w+\/|\.(?:pdf|txt|csv|docx?|md|xlsx?)\b/i.test(query)
}

export function suggestions(terms: string[]): string[] {
  return [...new Set(terms.map(t => t.trim()).filter(validSearch))].slice(0, 3)
}

export function pastedDraft(text: string): Draft {
  const pages: Draft['pages'] = []
  let remaining = text.slice(0, pasteLimit)
  while (remaining.length) {
    let end = Math.min(4000, remaining.length)
    if (end < remaining.length) {
      const at = Math.max(remaining.lastIndexOf('\n', end - 1), remaining.lastIndexOf(' ', end - 1))
      if (at > 3000) end = at + 1
      if (/[\uD800-\uDBFF]/.test(remaining[end - 1])) end--
    }
    const number = pages.length + 1
    if (remaining.slice(0, end).trim()) pages.push({ number, label: 'Section ' + number, text: remaining.slice(0, end) })
    remaining = remaining.slice(end)
  }
  return { name: 'Pasted draft', pages, terms: [], truncated: text.length > pasteLimit }
}

export interface FindingEntry { opinion: Opinion; finding: ReviewFinding }

export function findings(opinions: Opinion[]): FindingEntry[] {
  const weight = ({ comparison, severity }: ReviewFinding): number =>
    comparison?.verdict === 'close' ? 0 : comparison?.verdict === 'partial' ? 1 :
      severity === 'major' ? 2 : severity === 'minor' ? 3 : 4
  return opinions.flatMap(opinion => opinion.findings.map(finding => ({ opinion, finding })))
    .sort((a, b) => weight(a.finding) - weight(b.finding))
}

/** A passage may occur more than once. Mark every literal match on the reported page, never an approximate sentence. */
export function passages(text: string, quote: string): { start: number; end: number }[] {
  if (!quote.trim()) return []
  const result: { start: number; end: number }[] = []
  for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + quote.length)) {
    result.push({ start: i, end: i + quote.length })
  }
  return result
}
