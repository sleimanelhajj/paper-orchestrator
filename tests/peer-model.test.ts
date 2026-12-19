import { describe, expect, it } from 'vitest'
import type { Opinion, ReviewFinding } from '../src/shared/peer'
import { findings, passages, pastedDraft, pasteLimit, suggestions, validSearch } from '../src/renderer/src/components/peer-model'

describe('draft review', () => {
  it('only suggests nonempty public queries within both caps', () => {
    expect(suggestions(['  ', 'a '.repeat(13), 'z'.repeat(121), ' same ', 'same', 'next', 'more', 'extra']))
      .toEqual(['same', 'next', 'more'])
    expect(validSearch('a '.repeat(12))).toBe(true)
    expect(validSearch('x'.repeat(120))).toBe(true)
    expect(validSearch('author@example.org')).toBe(false)
    expect(validSearch('https://example.org')).toBe(false)
    expect(validSearch('draft.pdf')).toBe(false)
  })
  it('keeps manuscript wording and section numbers stable, including surrogate pairs', () => {
    const text = 'a'.repeat(3999) + '𠮷' + ' heading and sentence.\n'.repeat(6000)
    const draft = pastedDraft(text)
    expect(draft.pages.map(p => p.text).join('')).toBe(text)
    expect(draft.pages.every((p, i) => p.number === i + 1 && p.text.length <= 4000 && !/[\uD800-\uDBFF]$/.test(p.text))).toBe(true)
    expect(draft.pages.length).toBeLessThan(100)
    expect(pastedDraft('x'.repeat(pasteLimit + 1)).truncated).toBe(true)
    expect(draft.terms).toEqual([])
  })
  it('highlights exact passages, including repeated literal punctuation, without approximating a quote', () => {
    const quote = 'Ratio [a.*] = 3.1'
    const text = 'x ' + quote + ' vs ' + quote
    expect(passages(text, quote).map(({ start, end }) => text.slice(start, end))).toEqual([quote, quote])
    expect(passages(text, '')).toEqual([])
    expect(passages(text, 'ratio')).toEqual([])
  })
  it('surfaces close comparisons without hiding other reviewers or associating the wrong paper', () => {
    const item: ReviewFinding = { severity: 'major', issue: 'Check this', quote: 'A claim', action: 'Explain', page: 1 }
    const opinion: Opinion = { reviewer: 'claims', model: 'example', provider: 'chatgpt', discarded: 0, findings: [item] }
    const match: ReviewFinding = { ...item, comparison: { paper: 2, quote: 'Prior result', location: 'Abstract', overlap: 'Method', difference: 'Data', verdict: 'close' } }
    const list = findings([opinion, { ...opinion, reviewer: 'novelty', findings: [match] }])
    expect(list.map(e => e.opinion.reviewer)).toEqual(['novelty', 'claims'])
    expect(list[0].finding.comparison?.paper).toBe(2)
  })
})
