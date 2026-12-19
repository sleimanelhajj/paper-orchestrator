import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { canResumeReview, reduce, type AppState } from '../src/renderer/src/store'
import type { RunEvent, RunSummary } from '../src/shared/ipc'

let state: AppState
vi.mock('../src/renderer/src/store', async importOriginal => ({
  ...await importOriginal<typeof import('../src/renderer/src/store')>(),
  useStore: () => ({ state })
}))
vi.stubGlobal('React', React)
vi.stubGlobal('document', { hidden: true })
const { default: RunView } = await import('../src/renderer/src/components/RunView')
const render = (): string => renderToStaticMarkup(React.createElement(RunView))
const runId = 'review'
const send = (e: RunEvent): void => { state = reduce(state, { t: 'event', e }) }
const collection = { total: 10, retrieved: 8, completed: 4, usable: 3, etaSeconds: 118 }
const progress = { type: 'progress', runId, metrics: {}, paused: false, collection } as const
const start = { t: 'runStarted', runId, title: 'Review', meta: { kind: 'review', template: 'Quick', outputDir: 'output' } } as const

beforeEach(() => {
  state = reduce({ runs: {}, seen: {} } as AppState, start)
})
afterAll(() => vi.unstubAllGlobals())

describe('review progress', () => {
  it('shows simultaneous retrieval and reading with separate counts as the queue grows', () => {
    send({ type: 'stage', runId, stage: 'retrieval', status: 'running' })
    send({ type: 'stage', runId, stage: 'reading', status: 'running' })
    send(progress)
    const html = render()
    expect(html).toContain('Full-text retrieval and Reading')
    expect(html).toContain('width:80%')
    expect(html).toContain('width:40%')
    expect(html).toContain('3 papers ready for synthesis')
    expect(html).toContain('About 2 min left for retrieval and reading')
    send({ ...progress, collection: { ...collection, total: 15, retrieved: 12, completed: 9, etaSeconds: 28 } })
    expect(render()).toContain('width:60%')
    expect(render()).toContain('About 30 s left')
  })

  it('withholds early continuation until evidence is usable and hides stale estimates', () => {
    send({ ...progress, collection: { ...collection, usable: 0, etaSeconds: undefined } })
    expect(render()).not.toMatch(/Continue with collected papers|left for retrieval/)
    send({ ...progress, paused: true })
    expect(render()).toContain('Continue with collected papers')
    expect(render()).not.toContain('left for retrieval')
    send(progress)
    state = reduce(state, { t: 'continueReview', runId })
    expect(render()).toContain('disabled="">Continuing…')
    state = reduce(state, { t: 'continueReview', runId, error: 'Unable to continue' })
    expect(render()).toContain('Unable to continue')
    send({ ...progress, collection: { ...collection, closing: true } })
    expect(render()).toContain('disabled="">Continuing…')
    send({ type: 'stage', runId, stage: 'writing', status: 'running' })
    expect(render()).not.toMatch(/Continuing…|ready for synthesis/)
  })

  it('resets terminal state on resume and preserves events received before the API resolves', () => {
    send(progress)
    send({ type: 'done', runId, ok: false, runDir: 'output', error: 'Run cancelled' })
    send({ type: 'stage', runId, stage: 'reading', status: 'running' })
    expect(state.runs[runId].stages.reading.status).toBe('pending')
    send({ type: 'resumed', runId })
    send({ type: 'stage', runId, stage: 'reading', status: 'running' })
    state = reduce(state, start)
    expect(state.runs[runId].done).toBeUndefined()
    expect(state.runs[runId].collection).toBeUndefined()
    expect(state.runs[runId].stages.reading.status).toBe('running')
  })

  it('offers recovery only for interrupted reviews that have saved progress', () => {
    const run: RunSummary = { runId, title: 'Review', kind: 'review', startedAt: 1, status: 'failed', runDir: 'output', resumable: true }
    expect(canResumeReview(run)).toBe(true)
    expect(canResumeReview({ ...run, status: 'cancelled' })).toBe(true)
    expect(canResumeReview({ ...run, kind: 'paper' })).toBe(false)
    expect(canResumeReview({ ...run, resumable: false })).toBe(false)
    expect(canResumeReview({ ...run, status: 'running' })).toBe(false)
    expect(canResumeReview({ ...run, status: 'done' })).toBe(false)
  })
})
