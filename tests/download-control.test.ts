import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ATTEMPT_MS, PAPER_MS } from '../src/engine/download-control'
import { retrieve, studyPapers, type EvidenceContext, type Study } from '../src/engine/evidence'
import * as pdf from '../src/engine/pdf'
import * as repositories from '../src/engine/repositories'
import type { ScholarPaper } from '../src/engine/scholar'

function paper(i: number): ScholarPaper {
  return { title: 'Paper ' + i, source: 'openalex', authors: [], year: 2020, abstract: 'Abstract',
    venue: 'Journal', citationCount: 0, pdfUrls: ['https://host' + i + '.example/file.pdf'] }
}
const text = { pages: ['Content'], total: 1, title: 'Paper', author: '', clipped: false }
const hanging = () => new Promise<Buffer>(() => {})
const review = (stop?: AbortSignal): NonNullable<EvidenceContext['review']> => ({
  stop, saved: () => undefined, restore: () => undefined, retrieved: vi.fn(async () => {}), complete: vi.fn(async () => {})
})
let ctx: EvidenceContext
beforeEach(async () => {
  ctx = {
    signal: new AbortController().signal, runDir: await fs.mkdtemp(join(tmpdir(), 'po-retrieval-')),
    stage: 'retrieval', question: 'Example', download: hanging,
    llm: { complete: async () => 'Notes', completeJSON: vi.fn() },
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), count: vi.fn(), stage: vi.fn() }
  }
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await fs.rm(ctx.runDir, { recursive: true, force: true })
})

describe('bounded full-text retrieval', () => {
  it('aborts stalled attempts and stops at the paper deadline even for a downloader ignoring abort', async () => {
    vi.useFakeTimers()
    const attempts: AbortSignal[] = []
    ctx.download = async (_, signal) => { attempts.push(signal); return hanging() }
    const pending = retrieve({ ...paper(0), pdfUrls: Array.from({ length: 7 }, (_, i) => paper(i).pdfUrls![0]) }, ctx)
    await vi.advanceTimersByTimeAsync(ATTEMPT_MS)
    expect(attempts[0].aborted).toBe(true)
    expect(attempts).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(PAPER_MS - ATTEMPT_MS)
    expect((await pending).attempts).toEqual(['host0.example · Timed out', 'Paper time limit reached'])
    expect(attempts.every(s => s.aborted)).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
    expect(await fs.readdir(ctx.runDir)).toEqual([])
  })

  it('limits host failures across replacement batches without blocking other hosts or future runs', async () => {
    vi.useFakeTimers()
    const download = vi.fn(async (url: string) => {
      throw new Error(url.includes('bad.example') ? 'HTTP 403' : 'HTTP 404')
    })
    ctx.download = download
    const sources = Array.from({ length: 40 }, (_, i) => ({ ...paper(i),
      pdfUrls: ['https://bad.example/' + i, 'https://other.example/' + i] }))
    const results = await studyPapers([], sources, true, ctx)
    expect(results.map(s => s.paper.title)).toEqual(sources.map(s => s.title))
    expect(download.mock.calls.filter(([url]) => url.includes('bad.example'))).toHaveLength(2)
    expect(download.mock.calls.filter(([url]) => url.includes('other.example'))).toHaveLength(40)
    const more = await studyPapers([], [sources[0]], true, ctx)
    expect(more[0].evidence.attempts).toContain('bad.example · Host cooling down')
    const fresh = await studyPapers([], [sources[0]], true, { ...ctx, signal: new AbortController().signal })
    expect(fresh[0].evidence.attempts).toContain('bad.example · HTTP 403')
    await vi.advanceTimersByTimeAsync(30_000)
    const later = await studyPapers([], [sources[0]], true, ctx)
    expect(later[0].evidence.attempts).toContain('bad.example · HTTP 403')
  })

  it('honors Retry-After immediately for a throttled host', async () => {
    vi.useFakeTimers()
    const download = vi.fn(async () => { throw Object.assign(new Error('HTTP 429'), { retryAfter: '90' }) })
    ctx.download = download
    await studyPapers([], [paper(0)], true, ctx)
    await vi.advanceTimersByTimeAsync(60_000)
    await studyPapers([], [paper(0)], true, ctx)
    expect(download).toHaveBeenCalledTimes(1)
  })

  it('tries the verified repository text before stalled publisher links', async () => {
    vi.spyOn(repositories, 'pmcCopy').mockResolvedValue({
      pdf: 'https://pmc.example/file.pdf', text: 'https://pmc.example/file.txt'
    })
    const body = 'Article body '.repeat(120)
    vi.spyOn(repositories, 'articleText').mockResolvedValue(body)
    const download = vi.fn(async () => { throw new Error('HTTP 404') })
    const result = await retrieve({ ...paper(0), pmcid: 'PMC1234' }, { ...ctx, download })
    expect(download).toHaveBeenCalledTimes(1)
    expect(result.document?.text.pages).toEqual([body])
    expect(await fs.readFile(join(ctx.runDir, result.document!.file), 'utf8')).toBe(body)
  })

  it('keeps collecting while three readers are blocked, with two concurrent PDF extractions', async () => {
    let active = 0, peak = 0, reading = 0
    let release!: () => void
    const blocked = new Promise<void>(resolve => { release = resolve })
    vi.spyOn(pdf, 'extractPdf').mockImplementation(async () => {
      peak = Math.max(peak, ++active)
      await new Promise<void>(resolve => setImmediate(resolve))
      active--
      return text
    })
    ctx.llm.complete = async () => { reading++; await blocked; return 'Notes' }
    ctx.download = vi.fn(async () => Buffer.from('%PDF-test'))
    ctx.review = review()
    const sources = Array.from({ length: 16 }, (_, i) => paper(i))
    const pending = studyPapers([], sources, true, ctx)
    try {
      await vi.waitFor(() => expect(ctx.review!.retrieved).toHaveBeenCalledTimes(16))
      expect(reading).toBe(3)
      expect(peak).toBe(2)
    } finally { release() }
    expect((await pending).map(s => s.paper.title)).toEqual(sources.map(p => p.title))
    expect(await fs.readdir(join(ctx.runDir, 'papers'))).toHaveLength(16)
  })

  it('continues with completed and restored studies, without turning skipped sources into abstracts', async () => {
    const stop = new AbortController()
    const saved: Study = { paper: paper(0), evidence: { label: 'Abstract only' } }
    const document = { paper: paper(1), text, file: 'papers/Collected.pdf' }
    ctx.review = { ...review(stop.signal), saved: i => i === 0 ? saved : undefined,
      restore: i => i === 1 ? { document, attempts: ['Collected'] } : undefined }
    const signals: AbortSignal[] = []
    ctx.download = async (_, s) => { signals.push(s); return hanging() }
    const pending = studyPapers([], Array.from({ length: 40 }, (_, i) => paper(i)), true, ctx)
    await vi.waitFor(() => expect(signals).toHaveLength(8))
    stop.abort()
    const results = await pending
    expect(results.map(s => s.paper.title)).toEqual(['Paper 0', 'Paper 1'])
    expect(results[1].evidence.notes).toBe('Notes')
    expect(ctx.review.retrieved).not.toHaveBeenCalled()
    expect(ctx.review.complete).toHaveBeenCalledTimes(1)
    expect(signals.every(s => s.aborted)).toBe(true)
    expect(signals).toHaveLength(8)
  })

  it('propagates run cancellation and skips queued downloads', async () => {
    const cancel = new AbortController()
    const download = vi.fn(hanging)
    const pending = studyPapers([], Array.from({ length: 40 }, (_, i) => paper(i)), true,
      { ...ctx, signal: cancel.signal, download })
    await vi.waitFor(() => expect(download).toHaveBeenCalledTimes(8))
    cancel.abort()
    await expect(pending).rejects.toThrow('Run cancelled')
    expect(download).toHaveBeenCalledTimes(8)
    expect(await fs.readdir(ctx.runDir)).toEqual([])
  })
})
