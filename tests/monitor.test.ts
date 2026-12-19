import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createAlert, due, MonitorStore, receive, searchAlert, view } from '../src/engine/monitor'
import { additions, baseline, extendReview } from '../src/engine/monitor-review'
import { decide, exportScreening, matchPaper, screen, summarize } from '../src/engine/screening'
import { writeJSON } from '../src/engine/util'
import type { Article } from '../src/shared/research'
import type { RunSummary } from '../src/shared/ipc'
import type { Decision } from '../src/shared/monitor'
import type { LLMClient, LLMRequest } from '../src/engine/types'
import type { ScholarPaper } from '../src/engine/scholar'

let dir: string
const criteria = { include: 'Prospective', exclude: 'Case report' }
const base: ScholarPaper = { title: 'Comparing reading outcomes', source: 'openalex', abstract: 'Original evidence',
  venue: 'Journal', authors: ['First Author'], year: 2024, citationCount: 0, doi: '10.1000/base' }
const extra = { ...base, title: 'New independent assessment', abstract: 'More evidence', doi: '10.1000/new', year: 2025 }
function article(id: string, p: ScholarPaper): Article {
  return { ...p, id, origin: 'web', access: 'Abstract only', starred: false, projects: ['general'], runs: [], addedAt: 1 }
}
const papers = [article('one', base), article('two', extra)]
const signal = new AbortController().signal
beforeEach(async () => { dir = await fs.mkdtemp(join(tmpdir(), 'po-monitor-')) })
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }) })

it('screens unique papers in two stages, validates reasons and exports an auditable flow', async () => {
  const all = [...papers,
    { ...papers[0], id: 'three', title: 'Alternative title', doi: 'https://doi.org/10.1000/BASE' },
    { ...papers[1], id: 'four', title: 'New independent assessment!', doi: undefined },
    { ...papers[0], title: '=OTHER()', id: 'five', doi: '10.1000/5' }]
  const rows = screen(all, [])
  expect(rows[2]).toMatchObject({ duplicateOf: 'one', match: 'DOI' })
  expect(rows[3]).toMatchObject({ duplicateOf: 'two', match: 'Title' })
  expect(matchPaper(papers[0], { ...papers[0], doi: '10.1000/conflict' })).toBeUndefined()
  const history: Decision[] = []
  function apply(id: string, verdict: Decision['verdict'], reason = ''): void {
    history.push(decide(criteria, screen(all, history), { type: 'decide', id, verdict, reason }))
  }
  expect(() => apply('three', 'eligible')).toThrow(/Choose/)
  expect(() => apply('one', 'included')).toThrow(/full-text/)
  expect(() => apply('one', 'excluded')).toThrow(/reason/)
  apply('one', 'eligible')
  apply('two', 'excluded', 'Case report')
  apply('five', 'eligible')
  apply('five', 'unavailable', 'No copy')
  apply('one', 'included')
  expect(summarize(screen(all, history))).toEqual({ identified: 5, duplicates: 2, pending: 0, screened: 3,
    excluded: 1, sought: 2, unavailable: 1, eligible: 0, assessed: 1, rejected: 0, included: 1 })
  await exportScreening(dir, all, criteria, history)
  expect(await fs.readFile(join(dir, 'screening.csv'), 'utf8')).toContain("'=OTHER()")
  expect(JSON.parse(await fs.readFile(join(dir, 'screening.json'), 'utf8'))).toMatchObject({ criteria, history })
  expect(await fs.readFile(join(dir, 'flow.svg'), 'utf8')).toContain('Reports included')
})

it('schedules only opted-in searches, overlaps publication dates and suppresses repeats or library records', async () => {
  const now = Date.UTC(2026, 9, 2)
  const day = 86400000
  expect(() => createAlert('read my notes.pdf', 'daily')).toThrow()
  const watch = createAlert('Reading outcomes', 'manual')
  expect(due(watch, now)).toBe(false)
  watch.frequency = 'weekly'
  expect(due(watch, now)).toBe(true)
  const lookup = vi.fn(async () => [base, extra, extra])
  const found = await searchAlert(watch, signal, now, lookup)
  expect(lookup).toHaveBeenCalledWith('Reading outcomes', '2026-07-04', '2026-10-02', signal)
  expect(receive(watch, found, [papers[0]], now)).toBe(1)
  watch.records[0].hidden = true
  expect(due(watch, now + day)).toBe(false)
  expect(due(watch, now + 7 * day)).toBe(true)
  expect(receive(watch, undefined, papers, now + 7 * day)).toBe(0)
  expect(watch.checked).toBe(now)
  expect(due(watch, now + 7 * day + 100)).toBe(false)
  await searchAlert(watch, signal, now + 8 * day, lookup)
  expect(lookup).toHaveBeenLastCalledWith('Reading outcomes', '2026-09-25', '2026-10-10', signal)
  expect(receive(watch, found, [papers[0]], now + 8 * day)).toBe(0)
})

it('keeps concurrent alert and protocol edits isolated by project and persistent across restarts', async () => {
  const file = join(dir, 'monitor.json')
  const store = new MonitorStore(file)
  const watch = createAlert('reading', 'daily')
  receive(watch, [base], [], 42)
  await Promise.all([
    store.edit('p', p => { p.protocol = criteria }),
    store.edit('p', p => { p.alerts.push(watch) }),
    store.edit('q', p => { p.protocol = { include: 'Other', exclude: 'Other' } })
  ])
  const reopened = new MonitorStore(file)
  const current = await reopened.get('p')
  expect(current.protocol).toEqual(criteria)
  expect((await reopened.get('q')).alerts).toEqual([])
  expect(view(current, []).alerts[0].matches).toHaveLength(1)
  expect(view(current, papers).alerts[0].matches).toHaveLength(0)
})

it('adds only selected new evidence, preserves earlier source numbers and chains versioned updates', async () => {
  const run: RunSummary = { runDir: join(dir, 'original'), runId: 'r', status: 'done', startedAt: 1, title: 'Review', kind: 'review' }
  const claims = [{ heading: 'Original', paragraphs: [{ text: 'Earlier result.', sources: [1] }] }]
  await writeJSON(join(run.runDir, 'search.json'), { topic: 'Reading', researchCutoff: '2024-03', searches: [] })
  await writeJSON(join(run.runDir, 'sources.json'), [{ id: 1, paper: base, key: 'Base', evidence: { label: 'Abstract only' } }])
  await writeJSON(join(run.runDir, 'claims.json'), claims)
  const prior = await baseline(run, [], papers)
  expect(prior.base.candidates).toEqual(['two'])
  expect(() => additions(['one'], prior.base, papers)).toThrow()
  expect(() => additions(['two', 'two'], prior.base, papers)).toThrow(/duplicate/)
  const getPaper = vi.fn(async () => extra)
  const chosen = additions(['two'], prior.base, papers)
  const llm: LLMClient = {
    complete: vi.fn(),
    async completeJSON<T>(req: LLMRequest) {
      expect(req.prompt).toContain('Earlier result.')
      expect(req.prompt).toContain('More evidence')
      return { sections: [{ heading: 'Comparison', paragraphs: [
        { text: 'Additional support.', sources: [1, 2] }, { text: 'Invalid.', sources: [2, 3] }
      ] }] } as T
    }
  }
  const revise = (provider: LLMClient) => extendReview(prior, 'r', chosen, provider, vi.fn(), getPaper, dir, signal)
  await expect(revise({ ...llm, completeJSON: async <T>() => ({ sections: claims }) as T })).rejects.toThrow(/cite/)
  const revision = await revise(llm)
  expect(revision.folder).not.toBe(run.runDir)
  expect(JSON.parse(await fs.readFile(join(run.runDir, 'claims.json'), 'utf8'))).toEqual(claims)
  const updated = await baseline(run, [revision], papers)
  expect(updated.base.candidates).toEqual([])
  expect(updated.sections[0]).toEqual(claims[0])
  expect(updated.sections[1].paragraphs).toEqual([{ text: 'Additional support.', sources: [1, 2] }])
  expect(updated.sources.map(s => s.id)).toEqual([1, 2])
  expect(await fs.readFile(join(revision.folder, 'review.html'), 'utf8')).toContain('Living review')
  expect(JSON.parse(await fs.readFile(join(revision.folder, 'provenance.json'), 'utf8'))).toMatchObject({ runId: 'r', previousRevision: 0, previousCount: 1 })
})
