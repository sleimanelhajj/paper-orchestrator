import { beforeAll, describe, expect, it } from 'vitest'
import { createLLMClient, ProviderAuthError, ProviderLimitError, retryConfig, type LLMCallEvent } from '../../src/engine/llm'
import { DEFAULT_MODELS } from '../../src/shared/ipc'
import { makeFakeCli } from './fake-cli'
import { existsSync } from 'node:fs'
import os from 'os'
import path from 'path'

beforeAll(() => {
  retryConfig.baseMs = 10
  // keep the user's real ~/.codex (config.toml, models cache) out of these tests
  process.env.CODEX_HOME = path.join(os.tmpdir(), 'po-no-codex-home')
})

function client(kind: 'claude' | 'codex', cli: string, extra: object = {}, events: LLMCallEvent[] = []) {
  return createLLMClient({
    provider: kind === 'claude' ? 'claude' : 'chatgpt',
    models: DEFAULT_MODELS[kind === 'claude' ? 'claude' : 'chatgpt'],
    signal: new AbortController().signal,
    workDir: os.tmpdir() + '/po-test-work',
    cliPaths: { [kind]: cli },
    onCall: (e) => events.push(e),
    ...extra
  } as any)
}

describe('claude provider', () => {
  it('passes prompt on stdin, model/system flags, strips API keys, emits events', async () => {
    process.env.ANTHROPIC_API_KEY = 'sk-secret'
    const f = await makeFakeCli('claude')
    await f.setMode({ mode: 'ok', answer: 'the answer' })
    const events: LLMCallEvent[] = []
    const out = await client('claude', f.cli, {}, events).complete({ role: 'planner', system: 'SYS "quoted" %PATH%', prompt: 'PROMPT with "quotes"\nline2', label: 'outline' })
    delete process.env.ANTHROPIC_API_KEY
    expect(out).toBe('the answer')
    const [c] = await f.calls()
    expect(c.input).toBe('PROMPT with "quotes"\nline2')
    expect(c.system).toBe('SYS "quoted" %PATH%')
    expect(c.args).toContain('-p')
    expect(c.args[c.args.indexOf('--model') + 1]).toBe('opus')
    expect(c.args[c.args.indexOf('--tools') + 1]).toBe('')
    expect(c.args).toContain('--strict-mcp-config')
    expect(c.env.a).toBeNull()
    expect(events.map((e) => e.phase)).toEqual(['start', 'end'])
    expect(events[0].label).toBe('outline')
  })

  it('allows only Read and adds image dirs when images are given', async () => {
    const f = await makeFakeCli('claude')
    await client('claude', f.cli).complete({ role: 'critic', prompt: 'look', images: [os.tmpdir() + '/x/fig.png'] })
    const [c] = await f.calls()
    expect(c.args[c.args.indexOf('--tools') + 1]).toBe('Read')
    expect(c.args).toContain('--add-dir')
    expect(c.input).toContain('fig.png')
  })

  it('maps limit and auth errors', async () => {
    const f = await makeFakeCli('claude')
    await f.setMode({ mode: 'limit' })
    await expect(client('claude', f.cli).complete({ role: 'writer', prompt: 'x' })).rejects.toBeInstanceOf(ProviderLimitError)
    expect((await f.calls()).length).toBe(1) // not retried
    await f.setMode({ mode: 'auth' })
    await expect(client('claude', f.cli).complete({ role: 'writer', prompt: 'x' })).rejects.toBeInstanceOf(ProviderAuthError)
  })

  it('retries transient errors then succeeds', async () => {
    const f = await makeFakeCli('claude')
    await f.setMode({ mode: 'transient', failFirst: 2, answer: 'ok now' })
    expect(await client('claude', f.cli).complete({ role: 'writer', prompt: 'x' })).toBe('ok now')
    expect((await f.calls()).length).toBe(3)
  })

  it('missing CLI -> ProviderAuthError', async () => {
    await expect(client('claude', 'C:\\definitely\\not\\here\\claude.exe').complete({ role: 'writer', prompt: 'x' })).rejects.toBeInstanceOf(ProviderAuthError)
  })

  it('other failures carry stderr', async () => {
    const f = await makeFakeCli('claude')
    await f.setMode({ mode: 'other' })
    await expect(client('claude', f.cli).complete({ role: 'writer', prompt: 'x' })).rejects.toThrow(/kaboom/)
  })

  it('completeJSON retries on bad JSON and parses fenced JSON', async () => {
    const f = await makeFakeCli('claude')
    await f.setMode({ answers: ['not json at all', 'Here:\n```json\n{"ok":true}\n```'] })
    expect(await client('claude', f.cli).completeJSON({ role: 'fast', prompt: 'p' })).toEqual({ ok: true })
    const calls = await f.calls()
    expect(calls.length).toBe(2)
    expect(calls[0].input).toContain('ONLY valid JSON')
  })

  it('respects maxParallel', async () => {
    const f = await makeFakeCli('claude')
    await f.setMode({ mode: 'ok', answer: 'a', sleepMs: 400 })
    const c = client('claude', f.cli, { maxParallel: 2 })
    await Promise.all([1, 2, 3, 4].map(() => c.complete({ role: 'writer', prompt: 'x' })))
    const times = (await f.calls()).map((x) => x.t as number).sort((a, b) => a - b)
    expect(times[2] - times[0]).toBeGreaterThanOrEqual(350) // third started only after first two finished
  }, 20000)

  it('uses separate temporary working directories and cleans them after isolated requests', async () => {
    const f = await makeFakeCli('claude')
    const c = client('claude', f.cli, { isolateRequests:true })
    await Promise.all(['methods','gaps','evidence'].map(prompt=>c.complete({ role:'researcher', prompt })))
    const dirs = (await f.calls()).map(call=>call.cwd)
    expect(new Set(dirs).size).toBe(3)
    for (const dir of dirs) {
      expect(path.basename(dir)).toMatch(/^po-agent-/)
      expect(existsSync(dir)).toBe(false)
    }
  })

  it('counts a completed CLI before pausing and ignores cancelled calls in the queue', async () => {
    const f = await makeFakeCli('claude')
    const events:LLMCallEvent[]=[]
    const ctrl=new AbortController()
    let checks=0
    const checkpoint=async () => {
      if (++checks===2) {
        expect(events.map(e=>e.phase)).toEqual(['start','end'])
        ctrl.abort()
      }
    }
    const c=client('claude',f.cli,{checkpoint,signal:ctrl.signal,maxParallel:1},events)
    const settled=await Promise.allSettled(['first','queued'].map(prompt=>c.complete({role:'researcher',prompt})))
    expect(settled[1].status).toBe('rejected')
    expect(events.map(e=>e.phase)).toEqual(['start','end'])
    expect(await f.calls()).toHaveLength(1)
  })

  it('kills the child on abort', async () => {
    const f = await makeFakeCli('claude')
    await f.setMode({ mode: 'ok', answer: 'a', sleepMs: 5000 })
    const ac = new AbortController()
    const c = client('claude', f.cli, { signal: ac.signal })
    const p = c.complete({ role: 'writer', prompt: 'x' })
    setTimeout(() => ac.abort(), 300)
    await expect(p).rejects.toThrow()
  })
})

describe('codex provider', () => {
  it('uses stdin, -o file, read-only sandbox, prepends system, strips OPENAI_API_KEY', async () => {
    process.env.OPENAI_API_KEY = 'sk-x'
    const f = await makeFakeCli('codex')
    await f.setMode({ mode: 'ok', answer: 'codex says hi' })
    const out = await client('codex', f.cli).complete({ role: 'writer', system: 'BE BRIEF', prompt: 'hello', images: [os.tmpdir() + '/a.png'] })
    delete process.env.OPENAI_API_KEY
    expect(out).toBe('codex says hi')
    const [c] = await f.calls()
    expect(c.args[0]).toBe('exec')
    expect(c.args[c.args.indexOf('-s') + 1]).toBe('read-only')
    expect(c.args).toContain('--skip-git-repo-check')
    expect(c.args).toContain('-i')
    expect(c.args[c.args.length - 1]).toBe('-')
    // writer role: the everyday model at medium effort (no models cache in this test, so used as set)
    expect(c.args[c.args.indexOf('-m') + 1]).toBe(DEFAULT_MODELS.chatgpt.writer)
    expect(c.args[c.args.indexOf('-c') + 1]).toBe('model_reasoning_effort=medium')
    expect(c.input.startsWith('BE BRIEF')).toBe(true)
    expect(c.input).toContain('hello')
    expect(c.env.o).toBeNull()
  })

  it('passes -m when a model is set and maps limit', async () => {
    const f = await makeFakeCli('codex')
    await client('codex', f.cli, { models: { ...DEFAULT_MODELS.chatgpt, writer: 'gpt-5' } }).complete({ role: 'writer', prompt: 'x' })
    expect((await f.calls())[0].args).toContain('gpt-5')
    await f.setMode({ mode: 'limit' })
    await expect(client('codex', f.cli).complete({ role: 'writer', prompt: 'x' })).rejects.toBeInstanceOf(ProviderLimitError)
  })
})
