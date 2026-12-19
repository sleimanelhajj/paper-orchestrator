import { describe, expect, it, vi } from 'vitest'
import { AnalysisSessions, inProgress, keepAnalyses, newTab } from '../src/renderer/src/analysis-sessions'
import type { ResearchQuery, ResearchResult, Workspace } from '../src/shared/research'

const q: ResearchQuery = { projectId: 'p1', mode: 'matrix', ids: ['a', 'b'], prompt: 'Compare controls' }
const other: ResearchQuery = { ...q, projectId: 'p2' }
const different: ResearchQuery = { ...q, mode: 'chat' }
const draft = { ...newTab('matrix', q.ids), prompt: q.prompt, filter: 'study' }
const answer: ResearchResult = { id: 'result', mode: 'matrix', projectId: 'p1', scope: q.ids, items: [], createdAt: 100, prompt: q.prompt }
const empty: Workspace = { articles: [], results: [], claims: [], projects: [{ id: 'p1', name: 'A', memory: '', createdAt: 0 }] }
function setup() {
  let resolve!: (r: ResearchResult) => void
  let reject!: (e: Error) => void
  const deferred = new Promise<ResearchResult>((ok, fail) => { resolve = ok; reject = fail })
  const saved = vi.fn()
  const cancel = vi.fn(async () => undefined)
  const request = vi.fn(() => deferred)
  const sessions = new AnalysisSessions(request, cancel, saved)
  return { sessions, reject, resolve, request, saved, cancel }
}

describe('Research tab changes', () => {
  it('retains running work without a mounted screen and publishes completion to the returning view', async () => {
    const { sessions, request, resolve, saved } = setup()
    const leave = sessions.subscribe(() => {})
    const pending = sessions.run(q, draft)
    leave()
    sessions.select(q, [])
    sessions.select(q, ['other'])
    sessions.edit(q, { ...draft, prompt: 'unrelated' })
    expect(sessions.read(q)).toMatchObject({ ids: q.ids, prompt: q.prompt, filter: 'study' })
    expect(inProgress(sessions.status())).toBe(true)
    await sessions.run(q, draft)
    await sessions.run(different, draft)
    expect(request).toHaveBeenCalledTimes(1)
    const returned = vi.fn()
    sessions.subscribe(returned)
    resolve(answer)
    await pending
    expect(returned).toHaveBeenCalledOnce()
    expect(saved).toHaveBeenCalledWith(answer)
    expect(sessions.read(q)?.result).toBe(answer)
    expect(inProgress(sessions.status())).toBe(false)
    sessions.seen(q)
    expect(sessions.status()).toBeUndefined()
    expect(sessions.read(q)?.result).toBe(answer)
  })
  it('routes background results to the originating project and tool only', async () => {
    const { sessions, resolve } = setup()
    const pending = sessions.run(q, draft)
    sessions.select(other, ['c'])
    sessions.select(different, ['a'])
    resolve(answer)
    await pending
    sessions.seen(other)
    expect(sessions.status()?.phase).toBe('ready')
    expect(sessions.read(other)?.result).toBeUndefined()
    expect(sessions.read(different)?.result).toBeUndefined()
    expect(sessions.read(q)?.result).toBe(answer)
    sessions.select(q, ['a'])
    expect(sessions.read(q)?.result).toBeUndefined()
    expect(sessions.read(q)?.ids).toEqual(['a'])
  })
  it('allows cancellation only by the owner, retains its draft and unlocks subsequent jobs', async () => {
    const { sessions, reject, cancel, request } = setup()
    const pending = sessions.run(q, draft)
    await sessions.stop(other)
    expect(cancel).not.toHaveBeenCalled()
    await sessions.stop(q)
    await sessions.stop(q)
    expect(cancel).toHaveBeenCalledOnce()
    expect(sessions.status()?.phase).toBe('stopping')
    reject(new Error('Analysis stopped.'))
    await pending
    expect(sessions.read(q)).toMatchObject({ error: 'Analysis stopped.', prompt: q.prompt })
    expect(inProgress(sessions.status())).toBe(false)
    request.mockResolvedValueOnce(answer)
    await sessions.run(q, draft)
    expect(sessions.read(q)).toMatchObject({ error: '', result: answer })
  })
  it('clears only a successful chat prompt and does not confuse modes', async () => {
    const { sessions, resolve } = setup()
    const pending = sessions.run(different, draft)
    resolve({ ...answer, mode:'chat' })
    await pending
    expect(sessions.read(different)?.prompt).toBe('')
    expect(sessions.read(q)).toBeUndefined()
  })
  it('preserves completed analysis if a library snapshot arrives late and never duplicates it', () => {
    const saved = { ...empty, results: [answer] }
    expect(keepAnalyses(empty, saved).results).toEqual([answer])
    expect(keepAnalyses(saved, saved).results).toEqual([answer])
    expect(keepAnalyses({ ...empty, projects: [] }, saved).results).toEqual([])
  })
})
