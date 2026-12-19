import { expect, it, vi } from 'vitest'
import { studioAnswer } from '../src/engine/studio-ai'
import type { Article, Passage, Project } from '../src/shared/research'
import type { StudioNote, StudioQuery, StudioTurn } from '../src/shared/studio'
import type { LLMRequest } from '../src/engine/types'

const project: Project = { id: 'p', name: 'Local project', memory: 'Study outdoor experiments', createdAt: 0 }
const paper = (id: string, title = 'Experiment ' + id): Article => ({ id, title, authors: [], year: 2024, venue: 'Journal',
  access: 'Full text', origin: 'web', projects: ['p'], abstract: '', runs: [], starred: false, addedAt: 1 })
const papers = [paper('a'), paper('b')]
const a = 'The control group scored 20 points.'
const b = 'The control group scored 30 points.'
const first = { excerpt: 1, quote: a }
const second = { excerpt: 2, quote: b }
const note: StudioNote = { id: 'n', projectId: 'p', body: 'Check sample sizes', sources: [], createdAt: 1, updatedAt: 1 }
const last: StudioTurn = { id: 'old', projectId: 'p', mode: 'chat', prompt: 'Previous question', answer: 'Earlier response', sources: [], createdAt: 1 }

function setup(sources: unknown[] = [first]) {
  const query: StudioQuery = { projectId: 'p', mode: 'chat', prompt: 'Summarize this comparison' }
  const notes = [note, { ...note, projectId: 'unrelated', body: 'foreign notes' }]
  const history = [last, { ...last, projectId: 'unrelated', answer: 'foreign response' }]
  const pages = vi.fn(async (articleId: string): Promise<Passage[]> => [
    { articleId, location: 'Page 2', text: articleId === 'b' ? b : a }
  ])
  const calls: LLMRequest[] = []
  const ctl = new AbortController()
  const llm = { complete: vi.fn(), async completeJSON<T>(req: LLMRequest) {
    calls.push(req)
    return { paragraphs: [{ text: 'The values differ.', sources }] } as T
  } }
  const ask = (q: Partial<StudioQuery> = {}, books = papers) =>
    studioAnswer({ ...query, ...q }, project, books, notes, history, pages, llm, ctl.signal)
  return { ask, pages, calls, ctl }
}

it('keeps the selected project context, excludes foreign history and numbers exact quotes in use order', async () => {
  const ctx = setup([second, first, second])
  const response = await ctx.ask()
  expect(response.answer).toBe('The values differ. [1] [2]')
  expect(response.sources).toEqual([{ articleId: 'b', location: 'Page 2', text: b }, { articleId: 'a', location: 'Page 2', text: a }])
  expect(ctx.calls[0].prompt).toContain(note.body)
  expect(ctx.calls[0].prompt).toContain(last.answer)
  expect(ctx.calls[0].prompt).not.toContain('foreign')
  await expect(ctx.ask({ ids: ['missing'] })).rejects.toThrow(/project/)
  await expect(ctx.ask({ projectId: 'other' })).rejects.toThrow()
})

it('limits automatic scope to 40 relevant papers and respects explicit scope', async () => {
  const ctx = setup()
  const books = Array.from({ length: 60 }, (_, i) => paper(String(i)))
  books.push(paper('important', 'Metabolomic mechanisms'))
  await ctx.ask({ prompt: 'Metabolomic mechanisms' }, books)
  expect(ctx.pages).toHaveBeenCalledTimes(40)
  expect(ctx.pages).toHaveBeenCalledWith('important')
  ctx.pages.mockClear()
  await ctx.ask({ ids: ['a'] })
  expect(ctx.pages).toHaveBeenCalledTimes(1)
  expect(ctx.pages).toHaveBeenCalledWith('a')
  expect(ctx.calls[1].prompt).not.toContain(b)
})

it('validates the selected passage against the right article and page before asking', async () => {
  const ctx = setup()
  const selection = { articleId: 'a', page: 2, quote: a }
  const answer = await ctx.ask({ mode: 'selection', selection })
  expect(answer.sources[0]).toEqual({ articleId: 'a', location: 'Page 2', text: a })
  expect(ctx.pages).not.toHaveBeenCalledWith('b')
  await expect(ctx.ask({ mode: 'selection', selection: { ...selection, page: 3 } })).rejects.toThrow(/selection/)
  await expect(ctx.ask({ mode: 'selection', selection: { ...selection, quote: b } })).rejects.toThrow(/selection/)
  expect(ctx.calls).toHaveLength(1)
})

it('requires two different papers and checks all quotations in contradiction mode', async () => {
  await expect(setup([first, first]).ask({ mode: 'contradictions' })).rejects.toThrow(/two papers/)
  await expect(setup([first, { excerpt: 2, quote: a }]).ask({ mode: 'contradictions' })).rejects.toThrow(/quotation/)
  await expect(setup([first, second]).ask({ mode: 'contradictions' })).resolves.toMatchObject({ answer: 'The values differ. [1] [2]' })
  await expect(setup([first, second]).ask({ mode: 'contradictions', ids: ['a'] })).rejects.toThrow(/two papers/)
})

it('passes the existing chapter to the writer and rejects fabricated sources', async () => {
  const ctx = setup()
  const turn = await ctx.ask({ mode: 'draft', chapter: 'This is the original draft.' })
  expect(ctx.calls[0].role).toBe('writer')
  expect(JSON.parse(ctx.calls[0].prompt).chapter).toBe('This is the original draft.')
  expect(turn.answer).toContain('[1]')
  await expect(setup([{ excerpt: 100, quote: a }]).ask({ mode: 'draft' })).rejects.toThrow(/quotation/)
})

it('supports project planning without papers and checks cancellation before calls', async () => {
  const ctx = setup([])
  expect((await ctx.ask({}, [])).sources).toEqual([])
  expect(ctx.calls[0].system).toContain('No paper evidence')
  await expect(setup([first]).ask({}, [])).rejects.toThrow(/quotation/)
  ctx.ctl.abort()
  await expect(ctx.ask()).rejects.toThrow(/cancel/i)
  expect(ctx.calls).toHaveLength(1)
})
