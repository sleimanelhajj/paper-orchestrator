import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RunProgress } from '../src/engine/run-progress'
import { discover, freshQueries, type SearchContext } from '../src/engine/agents/discovery'
import { validateReview } from '../src/engine/agents/review'
import type { ScholarPaper } from '../src/engine/scholar'
import { CancelledError, type LLMRequest } from '../src/engine/types'

describe('run controls', () => {
  it('holds all workers, handles quick resume/pause and keeps metric snapshots independent', async () => {
    const updates = vi.fn()
    const gate = new RunProgress(new AbortController().signal, updates)
    gate.setPaused(true)
    const task = vi.fn()
    const jobs = [gate.checkpoint().then(task), gate.checkpoint().then(task)]
    gate.count('screened', 3)
    gate.setPaused(false)
    gate.setPaused(true)
    await Promise.resolve()
    expect(task).not.toHaveBeenCalled()
    gate.setPaused(false)
    await Promise.all(jobs)
    gate.count('screened', 2)
    expect(task).toHaveBeenCalledTimes(2)
    expect(updates.mock.calls[1]).toEqual([{ screened: 3 }, true])
    expect(updates.mock.calls.at(-1)).toEqual([{ screened: 5 }, false])
  })

  it('immediately releases a paused run on cancellation without starting more work', async () => {
    const ctl = new AbortController()
    const gate = new RunProgress(ctl.signal, vi.fn())
    gate.setPaused(true)
    const waiting = gate.checkpoint()
    ctl.abort()
    await expect(waiting).rejects.toThrow(CancelledError)
    gate.setPaused(true)
    await expect(gate.checkpoint()).rejects.toThrow(CancelledError)
    gate.count('downloaded')
    expect(gate.metrics).toEqual({})
  })
})

describe('deep research', () => {
  let runDir: string
  beforeEach(async () => { runDir = await fs.mkdtemp(join(tmpdir(), 'po-deep-')) })
  afterEach(async () => { await fs.rm(runDir, { recursive: true, force: true }) })
  const options = validateReview({
    topic: 'Compare catalogs', fromYear: 2021, researchCutoff: '2024-03', maxSources: 10, openAccessOnly: true, deep: true
  })
  const original: ScholarPaper = {
    title: 'Finding books', source: 's2', openAccess: true, abstract: 'A catalog study.', authors: ['Researcher'],
    year: 2022, venue: 'Conference', citationCount: 2, doi: '10.1000/book'
  }

  it('deduplicates and bounds public follow-up queries', () => {
    expect(freshQueries([
      'Local catalog', null, ' HTTPS://localhost/x ', 'folder/data.csv', 'report.pdf', 'someone@example.com',
      'New   terms', 'NEW TERMS', 'New-terms', 'Controls', 'Cost', 'Cohorts', 'Other'
    ], ['local catalog'])).toEqual(['New terms', 'Controls', 'Cost', 'Cohorts'])
  })

  function context() {
    const ctl = new AbortController()
    const gate = new RunProgress(ctl.signal, vi.fn())
    const calls: LLMRequest[] = []
    const ctx: SearchContext = {
      runDir, signal: ctl.signal,
      log: { checkpoint: gate.checkpoint, count: gate.count, stage: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      search: vi.fn(async (q: string) => ({ papers: q === 'books' ? [original] : [
        { ...original, title: 'Same DOI' },
        { ...original, title: 'Additional review', doi: '10.1000/other' },
        { ...original, title: 'Private', doi: '10.1000/closed', openAccess: false },
        { ...original, title: 'Outdated', doi: '10.1000/old', year: 2010 }
      ] })),
      recent: async () => [],
      follow: async () => ({ details: new Map(), references: [{ ...original, title: 'Background', doi: '10.1000/back' }], newCitations: [], errors: [] }),
      llm: {
        complete: vi.fn(),
        completeJSON: async <T>(req: LLMRequest) => {
          calls.push(req)
          if (req.label === 'literature: follow-up queries') return { queries: ['books', 'Catalog controls'] } as T
          return { selected: [1, 3] } as T
        }
      }
    }
    return { ctx, calls, gate, ctl }
  }

  it('plans from the first selection, respects web filters, and counts unique candidates once', async () => {
    const { ctx, calls, gate } = context()
    const { picked } = await discover(options, ['books'], [], { notes: 'private marker' }, ctx)
    expect(options.thorough).toBe(true)
    const followUp = calls.find(c => c.label === 'literature: follow-up queries')!
    expect(JSON.parse(followUp.prompt).selection[0].title).toBe(original.title)
    expect(followUp.prompt).not.toContain('private marker')
    expect(ctx.search).toHaveBeenCalledWith('Catalog controls', expect.objectContaining({ cutoff: '2024-03', openAccessOnly: true }))
    expect(picked.map(p => p.title)).toEqual(['Finding books', 'Additional review'])
    expect(gate.metrics).toEqual({ searches: 5, screened: 3, excluded: 1 })
    const saved = JSON.parse(await fs.readFile(join(runDir, 'search.json'), 'utf8'))
    expect(saved.followUp).toEqual(['Catalog controls'])
    expect(saved.searches.at(-1).query).toBe('Follow-up · Catalog controls')
  })

  it('can recover when the first query returned zero records', async () => {
    const { ctx } = context()
    ctx.search = vi.fn(async (q: string) => ({ papers: q === 'books' ? [] : [original] }))
    const result = await discover(options, ['books'], [], undefined, ctx)
    expect(result.picked).toEqual([original])
  })

  it('respects pause before starting any network work', async () => {
    const { ctx, gate, ctl } = context()
    gate.setPaused(true)
    const pending = discover(options, ['books'], [], undefined, ctx)
    await Promise.resolve()
    expect(ctx.search).not.toHaveBeenCalled()
    ctl.abort()
    await expect(pending).rejects.toThrow(CancelledError)
    expect(ctx.search).not.toHaveBeenCalled()
  })
})
