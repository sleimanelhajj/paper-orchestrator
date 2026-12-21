import { describe, expect, it, vi } from 'vitest'
import type { LLMClient, LLMRequest } from '../src/engine/types'
import { analyzeSelection, checkInsights, rankPassages, validateSelection } from '../src/engine/insights'
import type { Article, ResearchQuery, Workspace } from '../src/shared/research'

const article: Article = {
  id: 'a', title: 'Primary paper', authors: [], year: 2025, venue: 'Venue', abstract: 'A shorter abstract.',
  origin: 'web', access: 'Full text', projects: ['first'], starred: false, addedAt: 1, runs: []
}
const workspace: Workspace = {
  articles: [article, { ...article, id: 'b', projects: ['second'] }, { ...article, id: 'c', title: 'Comparison paper' }],
  projects: [{ id: 'first', name: 'Main', memory: 'Remember my topic.', createdAt: 1 }],
  results: [], claims: []
}
const q: ResearchQuery = { mode: 'chat', projectId: 'first', ids: ['a'], prompt: 'How many samples?' }
const text = 'The researchers tested 28 samples.'
const page = { articleId: 'a', location: 'Page 12', text }
const excerpts = [{ ...page, paper: 1 }]
const row = { paper: 1, title: 'Supported', answer: 'There were 28 samples.', sources: [{ excerpt: 1, quote: text }] }
const fake = (items: unknown[]) => {
  const requests: LLMRequest[] = []
  const llm: LLMClient = { complete: vi.fn(), completeJSON: async <T>(request: LLMRequest) => {
    requests.push(request)
    return { items } as T
  } }
  return { llm, requests }
}

describe('Research with papers', () => {
  it('ranks windows inside individual pages without inventing a page number', () => {
    const ranked = rankPassages([
      { ...page, location: 'Page 1', text: 'Introduction to an experimental study.' },
      { ...page, text: 'background '.repeat(250) + text }
    ], 'tested 28 samples')
    expect(ranked[0].location).toBe('Page 12')
    expect(ranked[0].text).toContain(text)
    expect(rankPassages([], 'question')).toEqual([])
  })

  it('rejects unknown and unrelated projects before provider or PDF access', async () => {
    expect(() => validateSelection({ ...q, projectId: 'second' }, workspace)).toThrow('Choose an existing project')
    expect(validateSelection({ ...q, ids: ['a', 'a'] }, workspace)).toEqual([article])
    const { llm, requests } = fake([])
    const read = vi.fn(async () => [])
    await expect(analyzeSelection({ ...q, ids: ['a','b'] }, workspace, read, llm, new AbortController().signal)).rejects.toThrow('outside this project')
    expect(requests).toHaveLength(0)
    expect(read).not.toHaveBeenCalled()
  })

  it('requires an exact quote and matching numbered excerpt for every citation', () => {
    expect(checkInsights({ items: [row] }, 'verify', [article], excerpts)[0].sources).toEqual([page])
    for (const citation of [{ excerpt: 0, quote: text }, { excerpt: 1, quote: 'The researchers tested 29 samples.' }, { excerpt: '1', quote: text }]) {
      const bad = { ...row, sources: [...row.sources, citation] }
      expect(checkInsights({ items: [bad] }, 'gaps', [article], excerpts)).toEqual([])
    }
    expect(checkInsights({ items: [{ ...row, title: 'Probably true' }] }, 'verify', [article], excerpts)).toEqual([])
  })

  it('binds matrix titles and references to each source and removes duplicate rows', () => {
    const rows = [{ ...row, paper: 2 }, row, row]
    const items = checkInsights({ items: rows }, 'matrix', workspace.articles, excerpts)
    expect(items).toEqual([{ title: article.title, answer: row.answer, method: 'Not reported in excerpts',
      dataset: 'Not reported in excerpts', limitation: 'Not reported in excerpts', sources: [page] }])
  })

  it('uses only matching chat history and saves verified quotes', async () => {
    const { llm, requests } = fake([row])
    const ask = (w: Workspace) => analyzeSelection(q, w, async () => [page], llm, new AbortController().signal)
    const answer = await ask(workspace)
    expect(answer.items[0].sources).toEqual([page])
    await ask({ ...workspace, results: [answer, { ...answer, projectId: 'second', prompt: 'confidential' }, { ...answer, scope: ['a','c'], prompt: 'private' }] })
    const payload = JSON.parse(requests[1].prompt)
    expect(payload.projectNotes).toEqual('Remember my topic.')
    expect(payload.history).toEqual([{ question: q.prompt, answer: row.answer }])
    expect(requests[1].prompt).not.toMatch(/confidential|private/)
  })

  it('labels fallback abstract evidence and rejects unsupported model output', async () => {
    const { llm } = fake([{ ...row, sources: [{ excerpt: 1, quote: article.abstract }] }])
    const response = await analyzeSelection(q, workspace, async () => { throw new Error('Moved PDF') }, llm, new AbortController().signal)
    expect(response.items[0].sources[0].location).toBe('Abstract')
    await expect(analyzeSelection(q, workspace, async () => [], fake([row]).llm, new AbortController().signal)).rejects.toThrow('matching quotation')
  })

  it('cancels before sending private evidence', async () => {
    const { llm, requests } = fake([row])
    const ctl = new AbortController()
    ctl.abort()
    await expect(analyzeSelection(q, workspace, async () => [page], llm, ctl.signal)).rejects.toThrow()
    expect(requests).toHaveLength(0)
  })
})

describe('Gap finder', () => {
  const gap = {
    ...row, title: 'Small sample', kind: 'limitation', covered: '28 samples were tested.',
    answer: 'Precision remains unclear.', question: 'Does precision improve with a larger sample?',
    test: 'Compare confidence intervals at 28 and 100 samples.'
  }
  it('prioritizes caveats, opposing results and future research only in gap mode', () => {
    const pages = ['We tested 28 samples.', 'Discussion', 'Limitations', 'Future work', 'Contrary to prior findings'].map((text, i) =>
      ({ ...page, text, location: 'Page ' + i }))
    expect(rankPassages(pages, 'samples', 1)).toEqual([pages[0]])
    expect(rankPassages(pages, 'samples', 4, true)).toEqual([pages[2], pages[3], pages[4], pages[1]])
  })

  it('requires a concrete plan and exact quotes and rejects unsupported priority claims', () => {
    for (const patch of [{ test: '' }, { covered: '' }, { question: '' }, { kind: 'idea' },
      { answer: 'No previous studies tested this.' }, { sources: [{ excerpt: 1, quote: 'Only 20 samples were tested.' }] }]) {
      expect(checkInsights({ items: [{ ...gap, ...patch }] }, 'gaps', [article], excerpts)).toEqual([])
    }
  })

  it('requires two distinct cited papers for a conflict even when there are multiple quotes', () => {
    const sources = [...row.sources, { excerpt: 2, quote: 'The researchers' }]
    const conflict = { ...gap, kind: 'conflict', sources }
    const pages = [...excerpts, { ...excerpts[0], location: 'Page 2' }]
    for (const item of [conflict, { ...gap, title: 'Conflicting results', sources }]) {
      expect(checkInsights({ items: [item] }, 'gaps', workspace.articles, pages)).toEqual([])
    }
    const other = { ...pages[1], articleId: 'c', paper: 3 }
    const [item] = checkInsights({ items: [conflict] }, 'gaps', workspace.articles, [pages[0], other])
    expect(item.kind).toBe('conflict')
    expect(item.sources.map(s => s.articleId)).toEqual(['a', 'c'])
  })

  it('records actual excerpt coverage and structured evidence in a single call', async () => {
    const { llm, requests } = fake([gap])
    const result = await analyzeSelection({ ...q, mode: 'gaps', ids: ['a', 'a', 'c'] }, workspace,
      async id => id === 'a' ? [page] : [], llm, new AbortController().signal)
    expect(requests).toHaveLength(1)
    expect(result.gapCoverage).toEqual({ readable: 2, abstractOnly: 1 })
    expect(result.items[0]).toMatchObject({ kind: gap.kind, test: gap.test, covered: gap.covered, question: gap.question, sources: [page] })
  })
})
