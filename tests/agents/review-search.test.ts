import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { discover, type SearchContext } from '../../src/engine/agents/discovery'
import { planReviewQueries } from '../../src/engine/agents/review-search'
import { ProviderAuthError, ProviderLimitError, ProviderModelError } from '../../src/engine/llm/errors'
import { CancelledError, type LLMRequest } from '../../src/engine/types'
import type { ReviewOptions } from '../../src/shared/ipc'

const options: ReviewOptions = {
  topic: 'How do readers find new library books?', maxSources: 10, researchCutoff: '2025-02', fromYear: 2020
}
const brief = 'Compare search and browsing'

function setup(reply: (req: LLMRequest, index: number) => unknown) {
  const ctl = new AbortController()
  const calls: LLMRequest[] = []
  const ctx: SearchContext = {
    signal: ctl.signal, runDir: '', apiKey: 'private-api-key',
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), stage: vi.fn(), agent: vi.fn() },
    llm: {
      complete: vi.fn(),
      async completeJSON<T>(request: LLMRequest) {
        calls.push(request)
        return await reply(request, calls.length - 1) as T
      }
    }
  }
  return { calls, ctl, ctx }
}

describe('parallel search specialists', () => {
  it('starts three independent assignments together and orders results by priority when the core search finishes last', async () => {
    let release!: () => void
    const blocked = new Promise<void>(resolve => { release = resolve })
    const { ctx, calls } = setup(async (_req, i) => {
      if (i === 0) await blocked
      return { queries: [['Core topics', 'Catalogues'], ['Reading trials', 'CORE TOPICS'], ['Conflicting results', 'Follow up']][i] }
    })
    const result = planReviewQueries({ ...options, maxSources: 20 }, { notes: 'local notes' }, brief, ctx)
    await Promise.resolve()
    expect(calls.map(c=>c.label)).toEqual(['Search · Core studies', 'Search · Methods and comparisons', 'Search · Counterevidence'])
    expect(new Set(calls.map(c=>c.system)).size).toBe(3)
    for (const call of calls) {
      expect(JSON.parse(call.prompt)).toMatchObject({ topic:options.topic, fromYear:2020, researchCutoff:'2025-02', brief, context:{notes:'local notes'} })
      expect(call.prompt).not.toContain(ctx.apiKey)
    }
    release()
    expect(await result).toEqual(['Core topics', 'Reading trials', 'Conflicting results', 'Catalogues', 'Follow up'])
    expect(ctx.log.warn).not.toHaveBeenCalled()
  })

  it('takes the next unique term when specialists overlap, keeping technical punctuation', async () => {
    const { ctx } = setup((_req, i) => ({
      queries: [['C systems', 'Language history'], ['C SYSTEMS', 'C++ systems'], ['C# systems']][i]
    }))
    expect(await planReviewQueries(options, undefined, brief, ctx)).toEqual(['C systems', 'C++ systems', 'C# systems'])
  })

  it.each([[10, 3, 6], [20, 5, 10], [40, 8, 14]] as const)('keeps the combined query budgets for %i sources', async (maxSources, normal, extended) => {
    for (const thorough of [false, true]) {
      const { ctx } = setup((_r, i) => ({ queries: Array.from({ length: 21 }, (_, j) => 'search batch ' + i + ' item ' + j) }))
      const result = await planReviewQueries({ ...options, maxSources, thorough }, undefined, brief, ctx)
      expect(result).toHaveLength(thorough ? extended : normal)
      expect(result.slice(0, 3)).toEqual([0, 1, 2].map(i => 'search batch ' + i + ' item 0'))
    }
  })

  it('keeps usable proposals and reports missing specialists without leaking errors or private query candidates', async () => {
    const { ctx } = setup((_req, i) => {
      if (i === 0) throw new Error('provider detail secret')
      if (i === 1) return { queries: 'raw question' }
      return { queries: [3, null, 'private.pdf', 'memo.json', 'https://example.org', '/home/name/file',
        'person@example.org', 'C:\\Documents\\subject', 'C:/Users/sample', 'x'.repeat(221), 'Books  and   readers', 'books and readers', 'Libraries'] }
    })
    expect(await planReviewQueries(options,undefined,brief,ctx)).toEqual(['Books and readers','Libraries'])
    expect(ctx.log.agent).toHaveBeenCalledWith('search','fallback',expect.stringContaining('1 of 3'))
    expect(JSON.stringify(vi.mocked(ctx.log.warn).mock.calls)).not.toContain('secret')
  })

  it('never forwards the raw research prompt when all specialists return unusable data', async () => {
    const {ctx} = setup(()=>({queries:['private.pdf']}))
    expect(await planReviewQueries(options,undefined,brief,ctx)).toEqual([])
    expect(ctx.log.agent).toHaveBeenCalledWith('search','fallback',expect.stringContaining('0 of 3'))
  })

  it.each([ProviderAuthError,ProviderModelError,ProviderLimitError,CancelledError])('propagates fatal %s errors',async ErrorType=>{
    const error = new ErrorType('stop')
    const {ctx} = setup((_req,i)=>{
      if (i===1) throw error
      return {queries:['Books']}
    })
    await expect(planReviewQueries(options,undefined,brief,ctx)).rejects.toBe(error)
    expect(ctx.log.warn).not.toHaveBeenCalled()
  })

  it('honors cancellation at the checkpoint and while agents are working',async()=>{
    const before = setup(()=>({queries:['Books']}))
    before.ctx.log.checkpoint = async () => before.ctl.abort()
    await expect(planReviewQueries(options,undefined,brief,before.ctx)).rejects.toThrow(CancelledError)
    expect(before.calls).toHaveLength(0)
    const during = setup(async ()=>{
      await Promise.resolve()
      during.ctl.abort()
      return {queries:[' Books ']}
    })
    await expect(planReviewQueries(options,undefined,brief,during.ctx)).rejects.toThrow(CancelledError)
  })

  it('skips planning and public searches for local-only runs even if given stale terms', async () => {
    const {ctx,calls} = setup(()=>({queries:['Books']}))
    const localOnly = {...options,localOnly:true,deep:true,thorough:true}
    expect(await planReviewQueries(localOnly,undefined,brief,ctx)).toEqual([])
    const dir = await fs.mkdtemp(join(tmpdir(),'review-search-'))
    try {
      const search = vi.fn(async()=>({papers:[]}))
      const local = {source:'local' as const,title:'My paper',authors:[],year:null,venue:'',abstract:'',citationCount:0}
      const result = await discover(localOnly,['stale'],[local],undefined,{...ctx,runDir:dir,search})
      expect(result).toEqual({picked:[],searches:[]})
      expect(search).not.toHaveBeenCalled()
      expect(calls).toHaveLength(0)
    } finally { await fs.rm(dir,{recursive:true,force:true}) }
  })
})
