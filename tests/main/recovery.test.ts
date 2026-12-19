import { describe, it, vi, expect, afterEach } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promises as fs } from 'node:fs'
import { RunProgress } from '../../src/engine/run-progress'
import { recoveryDir, discardRecovery, restoreRequest, saveRequest } from '../../src/main/review-recovery'
import type { ReviewRequest, RunSummary } from '../../src/shared/ipc'

const folders: string[] = []
afterEach(async () => {
  vi.useRealTimers()
  for (const root of folders.splice(0)) await fs.rm(root, { recursive: true, force: true })
})

async function setup() {
  const root = await fs.mkdtemp(join(tmpdir(), 'po-recovery-'))
  folders.push(root)
  const runDir = join(root, 'reports')
  await fs.mkdir(runDir)
  const record: RunSummary = { runId: 'aabbccdd-1234-4567-8912-345678900000', startedAt: 1, runDir, kind: 'review',
    title: 'Trial', status: 'cancelled', provider: 'chatgpt', projectId: 'general', resumable: true }
  const req: ReviewRequest = { kind: 'review', provider: 'chatgpt', projectId: 'general', outputDir: root,
    maxSources: 40, topic: 'A question', fullTextOnly: true, downloadPdfs: true, researchCutoff: '2026-01', skillIds: ['a'] }
  const dir = recoveryDir(root, record.runId)
  await saveRequest(dir, record, Object.assign({}, req, { semanticScholarApiKey: 'NEVER-STORE' }))
  return { root, dir, record, req }
}

describe('restart a literature review', () => {
  it('uses a private profile record, retains the review constraints and discards unknown secrets', async () => {
    const { record, dir, req } = await setup()
    expect(await fs.readdir(record.runDir)).toEqual([])
    expect(await restoreRequest(dir, record)).toMatchObject(req)
    expect(await fs.readFile(join(dir, 'request.json'), 'utf8')).not.toContain('NEVER-STORE')
    await discardRecovery(dir)
    await expect(fs.stat(dir)).rejects.toMatchObject({code: 'ENOENT'})
  })
  it('binds a request to its project, folder, provider and interrupted state', async () => {
    const { record, dir, root } = await setup()
    for (const changed of [{ projectId: 'other' }, { provider: 'claude' }, { runDir: root }, { status: 'done' }] as const)
      await expect(restoreRequest(dir, { ...record, ...changed })).rejects.toThrow()
    expect(() => recoveryDir(root, '../outside')).toThrow()
    const unrelated = join(root, 'unrelated')
    await fs.writeFile(unrelated, 'unchanged')
    await fs.link(unrelated, join(record.runDir, 'sources.json'))
    await expect(restoreRequest(dir, record)).rejects.toThrow()
    expect(await fs.readFile(unrelated, 'utf8')).toBe('unchanged')
  })
  it('does not count paused time or completed work from a previous process in the estimate', () => {
    vi.useFakeTimers()
    const changed = vi.fn()
    const progress = new RunProgress(new AbortController().signal, changed)
    progress.collection({ total: 40, completed: 10, retrieved: 12, usable: 4 })
    expect(changed.mock.calls.at(-1)![2].etaSeconds).toBeUndefined()
    vi.advanceTimersByTime(12000)
    progress.setPaused(true)
    vi.advanceTimersByTime(60000)
    progress.setPaused(false)
    progress.collection({ total: 40, completed: 14, retrieved: 20, usable: 8 })
    expect(changed.mock.calls.at(-1)![2].etaSeconds).toBe(78)
  })
  it('Continue unpauses and ends downloads only when eligible, without cancelling the review', async () => {
    const changed = vi.fn()
    const ctl = new AbortController()
    const progress = new RunProgress(ctl.signal, changed)
    progress.collection({ total: 40, completed: 4, retrieved: 6, usable: 0 })
    expect(() => progress.continueReview()).toThrow()
    progress.collection({ total: 40, completed: 6, retrieved: 8, usable: 1 })
    progress.setPaused(true)
    const gate = progress.checkpoint()
    progress.continueReview()
    await gate
    expect(ctl.signal.aborted).toBe(false)
    expect(progress.continueWithCollected.aborted).toBe(true)
    expect(changed.mock.calls.at(-1)).toMatchObject([{}, false, { closing: true }])
    expect(() => progress.continueReview()).toThrow()
    progress.finishCollection()
    expect(changed.mock.calls.at(-1)).toEqual([{}, false])
  })
})
