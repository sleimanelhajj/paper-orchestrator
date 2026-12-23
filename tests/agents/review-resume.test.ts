import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { runReview } from '../../src/engine/agents/review'
import type { LLMRequest, Logger } from '../../src/engine/types'
import type { ReviewOptions } from '../../src/shared/ipc'
import type { CollectionProgress } from '../../src/shared/research'
import * as pdf from '../../src/engine/pdf'
import { reviewTeamAnswer } from '../review-team-fixture'

let root: string
let runDir: string
let checkpointDir: string
const options: ReviewOptions = {
  topic: 'Compare studies', indexes: ['s2'], researchCutoff: '2025-03', maxSources: 10, downloadPdfs: true
}
const draft = { sections: [{ heading: 'Findings', paragraphs: [{ text: 'The results agree.', sources: [1], support: [{ source: 1, quote: 'The results agree across the sampled groups.' }] }] }] }
beforeEach(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'review-resume-'))
  runDir = join(root, 'report')
  checkpointDir = join(root, 'private')
  await fs.mkdir(runDir)
  vi.spyOn(pdf, 'extractPdf').mockResolvedValue({ title: 'Study', author: 'Author', pages: ['The results agree across the sampled groups.'], total: 1, clipped: false })
})
afterEach(async () => {
  vi.restoreAllMocks()
  await fs.rm(root, { recursive: true, force: true })
})

function setup(count: number) {
  const ctl = new AbortController()
  const stop = new AbortController()
  const progress: CollectionProgress[] = []
  const log: Logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), stage: vi.fn(), count: vi.fn(),
    collection: state => progress.push(state) }
  const papers = Array.from({ length: count }, (_, i) => ({
    title: 'Paper ' + i, source: 's2' as const, year: 2024, venue: 'Journal', authors: ['Ada'], citationCount: 1,
    abstract: 'The results agree across the sampled groups.', pdfUrls: ['https://example.org/' + i]
  }))
  const search = vi.fn(async () => ({ papers }))
  const download = vi.fn(async (_url: string, _signal: AbortSignal) => Buffer.from('%PDF-test'))
  const complete = vi.fn(async (_req: LLMRequest) => 'Evidence')
  const answer = vi.fn(async (req: LLMRequest): Promise<unknown> => {
    if (req.label === 'literature: filter results') return { selected: papers.map((_, i) => i + 1) }
    if (req.label === 'Synthesize the literature' || req.label === 'Check source coverage and revise') return draft
    return reviewTeamAnswer(req, ['question'])
  })
  const llm = { complete, completeJSON: <T>(req: LLMRequest) => answer(req) as Promise<T> }
  return { signal: ctl.signal, continueWithCollected: stop.signal, llm, search, download, log, runDir, checkpointDir,
    ctl, stop, progress, answer, apiKey: 'not-for-checkpoints' }
}

it('resumes an interrupted check from the cited draft and private context without repeating earlier work', async () => {
  const ctx = setup(2)
  const contextDir = join(root, 'notes')
  await fs.mkdir(contextDir)
  await fs.writeFile(join(contextDir, 'memo.md'), 'Consider local conditions')
  const input = { ...options, thorough: true, contextDir }
  const original = ctx.answer.getMockImplementation()!
  ctx.answer.mockImplementation(async req => {
    if (req.label === 'Check source coverage and revise') throw new Error('Provider offline')
    return original(req)
  })
  await expect(runReview(input, ctx)).rejects.toThrow('Provider offline')
  const files = await fs.readdir(checkpointDir)
  expect(files).toHaveLength(3)
  const saved = JSON.parse(await fs.readFile(join(checkpointDir, '.review-checkpoint.json'), 'utf8'))
  expect(saved.plan).toMatchObject({ brief: expect.any(String), queries: ['question'] })
  expect(Object.keys(saved.specialists.reports).sort()).toEqual(['evidence', 'gaps', 'methods'])
  expect(saved.direction.assignment).toMatchObject({ priorities: [1], direction: expect.any(String), checks: expect.any(String) })
  expect(saved.draft.verified).toBe(false)
  for (const file of files) expect(await fs.readFile(join(checkpointDir, file), 'utf8')).not.toContain(ctx.apiKey)
  expect((await fs.readdir(runDir)).some(file => file.startsWith('.review-'))).toBe(false)
  await fs.unlink(join(contextDir, 'memo.md'))

  const next = setup(2)
  await runReview(input, { ...next, resume: true })
  expect(next.search).not.toHaveBeenCalled()
  expect(next.download).not.toHaveBeenCalled()
  expect(next.llm.complete).not.toHaveBeenCalled()
  expect(next.answer.mock.calls.map(([req]) => req.label)).toEqual(['Check source coverage and revise', 'Supervisor · Review final claims'])
  expect(next.answer.mock.calls[0][0].prompt).toContain('Consider local conditions')
  const report = await fs.readFile(join(runDir, 'review-team.json'), 'utf8')
  expect(report).not.toContain('Consider local conditions')
  expect(JSON.parse(report).team.supervisor.status).toBe('done')
  expect(next.log.count).toHaveBeenCalledWith('screened', 2)
  expect(next.log.stage).toHaveBeenCalledWith('verification', 'done', expect.any(String))
  expect(await fs.readdir(checkpointDir)).toEqual([])
})

it('retries only the final supervisor decision after the critic has saved a checked draft', async () => {
  const ctx = setup(1)
  const original = ctx.answer.getMockImplementation()!
  ctx.answer.mockImplementation(async req => {
    if (req.label?.startsWith('Gaps · ')) return { findings: [] }
    if (req.label === 'Check source coverage and revise') {
      return { sections: [...draft.sections, { heading: 'Omitted', paragraphs: [{ text:'No evidence', sources:[999] }] }] }
    }
    if (req.label === 'Supervisor · Review final claims') throw new Error('Provider offline')
    return original(req)
  })
  await expect(runReview(options, ctx)).rejects.toThrow('Provider offline')
  const saved = JSON.parse(await fs.readFile(join(checkpointDir, '.review-checkpoint.json'), 'utf8'))
  expect(saved.draft.verified).toBe(true)
  expect(saved.draft.rejected).toBe(1)
  expect(await fs.readdir(runDir)).not.toContain('review.html')
  const next = setup(1)
  await runReview(options, { ...next, resume: true })
  expect(next.answer.mock.calls.map(([req]) => req.label)).toEqual(['Supervisor · Review final claims'])
  const team=JSON.parse(await fs.readFile(join(runDir,'review-team.json'),'utf8'))
  expect(team.team.gaps.status).toBe('fallback')
  expect(team.results.omitted).toBe(1)
  expect(await fs.readFile(join(runDir,'review.html'),'utf8')).toContain('Omitted 1 duplicate or unsupported')
  expect(next.llm.complete).not.toHaveBeenCalled()
  expect(await fs.readdir(checkpointDir)).toEqual([])
})

it('retains completed studies and unread downloads on cancellation and preserves source order after resume', async () => {
  const ctx = setup(2)
  let resolve!: () => void
  const blocked = new Promise<void>(done => { resolve = done })
  ctx.llm.complete.mockImplementation(async req => {
    if (JSON.parse(req.prompt).title === 'Paper 0') await blocked
    return 'Evidence for ' + JSON.parse(req.prompt).title
  })
  ctx.log.collection = state => {
    if (state.retrieved === 2 && state.completed === 1) {
      ctx.ctl.abort()
      resolve()
    }
  }
  await expect(runReview(options, ctx)).rejects.toThrow(/cancel/i)
  const next = setup(2)
  await runReview(options, { ...next, resume: true })
  expect(next.progress[0]).toMatchObject({ total: 2, retrieved: 2, completed: 1, usable: 1 })
  expect(next.download).not.toHaveBeenCalled()
  expect(next.llm.complete).toHaveBeenCalledTimes(1)
  expect(await fs.readdir(join(runDir, 'papers'))).toHaveLength(2)
  const sources = JSON.parse(await fs.readFile(join(runDir, 'sources.json'), 'utf8'))
  expect(sources.map((s: {paper: {title: string}}) => s.paper.title)).toEqual(['Paper 0', 'Paper 1'])
  expect(sources[1].evidence.notes).toBe('Evidence for Paper 1')
})

it('closes pending transfers, skips replacements and preserves the early stop after a synthesis failure', async () => {
  const ctx = setup(12)
  ctx.download.mockImplementation(async (url, signal) => {
    if (url.endsWith('/0')) return Buffer.from('%PDF-test')
    if (!signal.aborted) await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
    throw signal.reason
  })
  ctx.log.collection = state => { if (state.usable) ctx.stop.abort() }
  const original = ctx.answer.getMockImplementation()!
  ctx.answer.mockImplementation(async req => {
    if (req.label === 'Synthesize the literature') throw new Error('Connection lost')
    return original(req)
  })
  const input = { ...options, fullTextOnly: true }
  await expect(runReview(input, ctx)).rejects.toThrow('Connection lost')
  expect(ctx.download.mock.calls.every(([url]) => !/\/(10|11)$/.test(url))).toBe(true)
  const next = setup(12)
  await runReview(input, { ...next, resume: true })
  expect(next.download).not.toHaveBeenCalled()
  expect(next.progress.at(-1)).toMatchObject({ closing: true, usable: 1 })
  expect(JSON.parse(await fs.readFile(join(runDir, 'sources.json'), 'utf8'))).toHaveLength(1)
})

it('counts attempts across replacement batches without treating abstracts as full text', async () => {
  const ctx = setup(13)
  ctx.download.mockImplementation(async url => {
    if (/\/[01]$/.test(url)) throw new Error('HTTP 404')
    return Buffer.from('%PDF-test')
  })
  await runReview({ ...options, fullTextOnly: true }, ctx)
  expect(ctx.progress).toContainEqual(expect.objectContaining({ total: 10, completed: 10, usable: 8 }))
  expect(ctx.progress.at(-1)).toMatchObject({ total: 12, retrieved: 12, completed: 12, usable: 10 })
  expect(ctx.progress.every((s, i, all) => !i || s.completed >= all[i - 1].completed)).toBe(true)
  expect(ctx.download).toHaveBeenCalledTimes(12)
})

it('rejects a path outside papers and a different request before making provider calls', async () => {
  const ctx = setup(1)
  ctx.llm.complete.mockRejectedValue(new Error('Interrupted'))
  await expect(runReview(options, ctx)).rejects.toThrow('Interrupted')
  const next = { ...setup(1), resume: true }
  await expect(runReview({ ...options, topic: 'Different' }, next)).rejects.toThrow(/saved review/)
  const file = join(checkpointDir, '.review-source-0.json')
  const data = JSON.parse(await fs.readFile(file, 'utf8'))
  data.item.document.file = '../private/secret.pdf'
  await fs.writeFile(file, JSON.stringify(data))
  await expect(runReview(options, next)).rejects.toThrow(/saved review/)
  expect(next.answer).not.toHaveBeenCalled()
  expect(next.llm.complete).not.toHaveBeenCalled()
  expect(next.download).not.toHaveBeenCalled()
})
