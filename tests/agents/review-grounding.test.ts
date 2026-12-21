import { describe, expect, it } from 'vitest'
import { checkDraft, headerDoi, matchesDownloadedPaper, orderCitations, reviewPassages } from '../../src/engine/agents/review-grounding'
import { suggestedFormat } from '../../src/shared/review-format'
import { localPaper } from '../../src/engine/evidence'
import type { ScholarPaper } from '../../src/engine/scholar'

const first = 'Accuracy reached 84% on the random split.'
const second = 'Accuracy fell to 61% on the external split.'
const sources = [{ passages: [{ location: 'Abstract', text: first }] },
  { passages: [{ location: 'Page 9', text: second }] }]
const valid = { text: 'Accuracy fell to 61% on external data.', sources: [2],
  support: [{ source: 2, location: 'Page 100', quote: second.replace('fell to', 'fell\nto') }] }
const read = (...paragraphs: unknown[]) => checkDraft({ sections: [{ heading: 'Evaluation', paragraphs }] }, sources)

describe('Review evidence', () => {
  it('ties every quotation to its cited paper and derives the page from the text', () => {
    const result = read(valid, { ...valid, support: [] }, { ...valid, sources: [1, 2] },
      { ...valid, support: [{ source: 2, quote: first }] }, { ...valid, support: [{ source: 1, quote: second }] },
      { ...valid, support: [{ source: 2, quote: 'Accuracy was 61% for all tasks.' }] })
    expect(result.rejected).toBe(5)
    expect(result.sections[0].paragraphs).toEqual([{ text: valid.text, sources: [2],
      support: [{ source: 2, quote: second, location: 'Page 9' }] }])
  })
  it('rejects substituted numbers and model-generated citations', () => {
    const changes = ['Accuracy reached 1%.', 'It was 0.88.', 'A change (Smith, 2018).', 'Jones et al. found an effect.',
      'See [2, 3].', 'See https://example.com', 'See doi:10.1080/article.', 'See \\citep{wrong}.']
    expect(read(...changes.map(text => ({ ...valid, text }))).rejected).toBe(changes.length)
  })
  it('keeps first-use numbering synchronized across multi-source paragraphs', () => {
    const { sections } = read(valid, { ...valid, sources: [1,2], support: [{ source: 1, quote: first }, ...valid.support] })
    const result = orderCitations(sections, [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }])
    expect(result.count).toBe(2)
    expect(result.sources.map(s => s.name)).toEqual(['B','A','C'])
    const paragraphs = result.sections[0].paragraphs
    expect(paragraphs.map(p => p.sources)).toEqual([[1],[2,1]])
    expect(paragraphs[1].support.map(p => p.source)).toEqual([2,1])
  })
})

const paper: ScholarPaper = { source: 's2', title: 'External validation of predictive methods', doi: '10.1000/a',
  year: 2025, venue: 'Journal', authors: ['A. Author'], abstract: '', citationCount: 1 }
const pdf = (...pages: string[]) => ({ title: paper.title, author: '', pages, total: pages.length, clipped: false })

it('checks original and cached PDF identifiers and ignores identifiers only mentioned in the body', () => {
  const different = pdf('doi:10.1000/b Abstract. As in doi:10.1000/a')
  expect(matchesDownloadedPaper(paper, different)).toBe(false)
  expect(() => localPaper('test.pdf', different, paper)).toThrow(/does not match/)
  expect(matchesDownloadedPaper(paper, pdf('DOI: 10.1000/A. Abstract doi:10.1000/b'))).toBe(true)
  expect(matchesDownloadedPaper({ ...paper, arxivId: '2310.12345v1' }, pdf('arXiv:2310.45678v2'))).toBe(false)
  expect(headerDoi(pdf('Abstract: discussed https://doi.org/10.1000/b'))).toBeUndefined()
  expect(headerDoi(pdf('doi:10.1000/a and doi:10.1000/b'))).toBeUndefined()
  expect(localPaper('test.pdf', pdf('https://doi.org/10.1000/A. Abstract')).doi).toBe('10.1000/a')
})

it('keeps the original page numbers and removes the bibliography from the review passages', () => {
  const text = pdf('', first, second + '\nReferences\n[1] Incorrect conclusion.', 'Further references.')
  const found = reviewPassages({ file: 'papers/research.pdf', paper, text }, 'external split')
  expect(found).toEqual([{ location: 'Page 3', text: second }, { location: 'Page 2', text: first }])
})

it('detects an explicit writing task without treating all mentions of theses as a chapter request', () => {
  expect(suggestedFormat('Write a literature review for my Ph.D. thesis about cities')).toBe('thesis')
  expect(suggestedFormat('Give me the related work section for a paper')).toBe('paper')
  expect(suggestedFormat('Explore thesis completion rates at universities')).toBe('review')
})
