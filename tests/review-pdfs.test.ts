import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { validateReview } from '../src/engine/agents/review'
import { ReviewCheckpoint } from '../src/engine/agents/review-checkpoint'
import { reviewPdfs } from '../src/engine/review-pdfs'
import type { EvidenceContext } from '../src/engine/evidence'
import { ResearchCache, hash } from '../src/engine/research-cache'
import type { ReviewOptions } from '../src/shared/ipc'
import { reviewTeamAnswer } from './review-team-fixture'

let root: string, folder: string, ctx: EvidenceContext
const options: ReviewOptions = { topic: 'Glacier retreat', researchCutoff: '2026-01', maxSources: 10, localOnly: true }
const bytes = (s: string): Buffer => Buffer.from('%PDF-' + s)
async function pdf(name: string, content = name): Promise<string> {
  const path = join(folder, name + '.pdf')
  await fs.writeFile(path, bytes(content))
  return path
}

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(join(tmpdir(), 'po-review-')))
  folder = join(root, 'input')
  await fs.mkdir(folder)
  ctx = {
    runDir: join(root, 'run'), signal: new AbortController().signal, stage: 'retrieval', question: options.topic,
    cache: new ResearchCache(root, 'test'), log: { info: vi.fn(), warn: vi.fn(), stage: vi.fn(), error: vi.fn() },
    llm: { complete: vi.fn(), completeJSON: vi.fn() }
  }
  vi.spyOn(ResearchCache.prototype, 'extract').mockImplementation(async data => ({
    title: '', author: '', total: 1, clipped: false, pages: [data.toString().slice(5)]
  }))
})
afterEach(async () => {
  vi.restoreAllMocks()
  await fs.rm(root, { recursive: true, force: true })
})

it('screens unlimited attachments and directories and keeps the best texts within the budget', async () => {
  const localPdfs = await Promise.all(Array.from({ length: 42 }, (_, i) => pdf('item' + i, 'glacier retreat ' + i)))
  const best = await pdf('Glacier retreat')
  const pdfFolders = Array.from({ length: 60 }, (_, i) => join(folder, '' + i))
  await Promise.all(pdfFolders.map(dir => fs.mkdir(dir)))
  const input = validateReview({ ...options, localPdfs: [...localPdfs, best], pdfFolders })
  const docs = await reviewPdfs(input, ctx)
  expect(docs).toHaveLength(10)
  expect(docs[0].paper.title).toBe('Glacier retreat')
  expect(ctx.cache?.extract).toHaveBeenCalledTimes(43)
  expect(ctx.llm.complete).not.toHaveBeenCalled()
  expect(ctx.llm.completeJSON).not.toHaveBeenCalled()
  expect(await reviewPdfs({ ...options, pdfFolders: [folder], localOnly: false }, ctx)).toHaveLength(5)
})

it('skips directory links, unreadable and irrelevant papers, deduplicates copies, resumes after originals disappear', async () => {
  const nested = join(folder, 'nested')
  await fs.mkdir(nested)
  const original = await pdf('opaque', 'glacier retreat')
  await fs.copyFile(original, join(nested, 'copy.PDF'))
  await pdf('unrelated')
  await fs.writeFile(join(folder, 'broken.pdf'), 'bad')
  const other = join(root, 'other')
  await fs.mkdir(other)
  await fs.writeFile(join(other, 'excluded.pdf'), bytes('glacier retreat ice'))
  await fs.symlink(other, join(folder, 'linked'), 'junction')
  const input = validateReview({ ...options, pdfFolders: [folder, nested, folder] })
  const docs = await reviewPdfs(input, ctx)
  expect(docs).toHaveLength(1)
  expect(ctx.cache?.extract).toHaveBeenCalledTimes(2)
  expect(ctx.log.warn).toHaveBeenCalled()
  const first = new ReviewCheckpoint(ctx.runDir, input)
  await first.plan({ queries: [], local: docs.map(d => d.paper) }, docs, false)
  await fs.rename(folder, join(root, 'archived'))
  const again = new ReviewCheckpoint(ctx.runDir, validateReview(input))
  await again.load(input, ctx.log)
  expect(again.restore(0)?.document?.text.pages).toEqual(['glacier retreat'])
})

it('prefers digest-verified Library metadata for saved and renamed PDFs and rejects tampered copies', async () => {
  const file = await pdf('unhelpful')
  const paper = { source: 'openalex' as const, title: 'Glacier retreat', authors: ['A'], year: 2021, citationCount: 0,
    abstract: '', venue: 'Example', doi: 'https://doi.org/10.1234/foo' }
  ctx.cache = new ResearchCache(root, 'test', [{ file, paper, digest: hash(bytes('unhelpful')) }])
  const saved = await reviewPdfs({ ...options, libraryScope: 'all' }, ctx)
  expect(saved[0].paper).toMatchObject({ title: paper.title, doi: '10.1234/foo', source: 'local' })
  const copy = await pdf('renamed', 'unhelpful')
  expect((await reviewPdfs({ ...options, localPdfs: [copy] }, ctx))[0].paper.title).toBe(paper.title)
  await pdf('unhelpful', 'glacier retreat')
  await expect(reviewPdfs({ ...options, libraryScope: 'project' }, ctx)).rejects.toThrow(/No readable/)
})

it('accepts expanded Windows path aliases but rejects explicit directory junctions', async () => {
  const file = await pdf('glacier retreat')
  const alias = join(root, 'junction')
  await fs.symlink(folder, alias, 'junction')
  await expect(reviewPdfs({ ...options, localPdfs: [join(alias, 'glacier retreat.pdf')] }, ctx))
    .rejects.toThrow(/symbolic links/)
  const expanded = join(root, 'long name', 'glacier retreat.pdf')
  vi.spyOn(fs, 'realpath').mockResolvedValue(expanded)
  const docs = await reviewPdfs({ ...options, localPdfs: [file] }, ctx)
  expect(docs).toHaveLength(1)
})

it('validates input and rejects missing roots', async () => {
  expect(() => validateReview(options)).toThrow(/Add PDFs/)
  expect(() => validateReview({ ...options, pdfFolders: ['relative'] })).toThrow(/full path/)
  await expect(reviewPdfs({ ...options, pdfFolders: [join(root, 'absent')] }, ctx)).rejects.toThrow(/Cannot scan/)
})
it('runs local-only from same-name files without requesting search terms or web results', async () => {
  const { runReview } = await import('../src/engine/agents/review')
  const nested = join(folder, 'nested')
  await fs.mkdir(nested)
  const quote = 'Glacier retreat was observed over three seasons.'
  await pdf('article', quote)
  await fs.writeFile(join(nested, 'article.pdf'), bytes('Glacier retreat data from the polar regions.'))
  const search = vi.fn()
  vi.mocked(ctx.llm.complete).mockResolvedValue(quote)
  vi.mocked(ctx.llm.completeJSON).mockImplementation(async req => reviewTeamAnswer(req) ?? {
    sections: [{ heading: 'Findings', paragraphs: [{ text: quote, sources: [1], support: [{ source: 1, quote }] }] }]
  })
  await runReview({ ...options, pdfFolders: [folder] }, { ...ctx, search })
  expect(search).not.toHaveBeenCalled()
  const calls = vi.mocked(ctx.llm.completeJSON).mock.calls.map(([r]) => r)
  expect(calls.some(r => r.label?.startsWith('Search · ') || r.label?.startsWith('literature:'))).toBe(false)
  expect(calls[0].label).toBe('Supervisor · Set research brief')
  expect(JSON.parse(calls[0].prompt).web).toBe(false)
  const report = JSON.parse(await fs.readFile(join(ctx.runDir, 'review-team.json'), 'utf8'))
  expect(report.team.search.status).toBe('skipped')
  expect(report.team.supervisor.status).toBe('done')
  expect(JSON.parse(await fs.readFile(join(ctx.runDir, 'sources.json'), 'utf8'))).toHaveLength(2)
})

it('only searches other projects after selecting the all-projects scope', async () => {
  const { ResearchStore } = await import('../src/engine/workspace')
  const store = new ResearchStore(join(root, 'library'))
  const { projects } = await store.update({ type: 'project', name: 'Other', memory: '' }, ctx.signal)
  const file = await pdf('Glacier retreat')
  await store.update({ type: 'import', projectId: projects[1].id, files: [file] }, ctx.signal)
  ctx.cache = await store.cacheFor(projects[0].id, 'test')
  await expect(reviewPdfs({ ...options, libraryScope: 'project' }, ctx)).rejects.toThrow(/No readable/)
  ctx.cache = await store.cacheFor(projects[0].id, 'test', true)
  expect(await reviewPdfs({ ...options, libraryScope: 'all' }, ctx)).toHaveLength(1)
})

it('keeps each local PDF once if the provider fails before planning and the original is moved', async () => {
  const { runReview } = await import('../src/engine/agents/review')
  const quote = 'Glacier retreat was observed over three seasons.'
  const file = await pdf('sample glacier retreat', quote)
  const input = { ...options, localPdfs: [file] }
  const checkpointDir = join(root, 'private')
  const search = vi.fn()
  vi.mocked(ctx.llm.complete).mockResolvedValue(quote)
  vi.mocked(ctx.llm.completeJSON).mockRejectedValueOnce(new Error('Provider offline'))
    .mockImplementation(async req => reviewTeamAnswer(req) ?? {
      sections: [{ heading:'Findings', paragraphs:[{ text:quote, sources:[1], support:[{source:1,quote}] }] }]
    })
  await expect(runReview(input,{ ...ctx, checkpointDir, search })).rejects.toThrow('Provider offline')
  const before = await fs.readdir(join(ctx.runDir,'papers'))
  expect(before).toHaveLength(1)
  await fs.unlink(file)
  await runReview(input,{ ...ctx, checkpointDir, search, resume:true })
  expect(await fs.readdir(join(ctx.runDir,'papers'))).toEqual(before)
  expect(search).not.toHaveBeenCalled()
})
