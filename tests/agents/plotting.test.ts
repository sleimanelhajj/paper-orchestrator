import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { promises as fs, existsSync } from 'fs'
import os from 'os'
import path from 'path'
import { spawnSync } from 'child_process'
import type { LLMClient, LLMRequest, RunContext } from '../../src/engine/types'
import { buildRunPaths } from '../../src/engine/pipeline'
import { runPlottingAgent } from '../../src/engine/agents/plotting'
import { runPython } from '../../src/engine/python'

function findPython(): string | null {
  for (const cand of ['C:\\Python312\\python.exe', 'python', 'python3']) {
    try {
      const r = spawnSync(cand, ['-c', 'import matplotlib'], { timeout: 30000 })
      if (r.status === 0) return cand
    } catch {
      /* try next */
    }
  }
  return null
}
const PYTHON = findPython()
const itPy = PYTHON ? it : it.skip

const GOOD_CODE = `import matplotlib.pyplot as plt
fig, ax = plt.subplots(figsize=(4, 3))
ax.bar(["A", "B"], [1, 2])
fig.savefig(OUTPUT_PATH, dpi=100, bbox_inches="tight")
`
const BAD_CODE = `import matplotlib.pyplot as plt\nraise RuntimeError("boom")\n`

interface FakeOpts {
  /** code returned for the initial code request, per figure id (default GOOD_CODE) */
  code?: (figId: string) => string
  fix?: string
  critic?: (round: number) => unknown
}

function fakeLLM(opts: FakeOpts = {}): { llm: LLMClient; calls: LLMRequest[] } {
  const calls: LLMRequest[] = []
  const code = (req: LLMRequest): string => '```python\n' + req.prompt + '\n```'
  void code
  const llm: LLMClient = {
    async complete(req) {
      calls.push(req)
      const label = req.label ?? ''
      const m = label.match(/^plot (\S+): (.*)$/)
      const figId = m?.[1] ?? ''
      const step = m?.[2] ?? ''
      if (step === 'plan') return 'A bar chart with bars A=1 and B=2.'
      if (step === 'style') return 'A styled bar chart with bars A=1 and B=2.'
      if (step === 'code' || step.startsWith('regen')) return '```python\n' + (opts.code ? opts.code(figId) : GOOD_CODE) + '\n```'
      if (step.startsWith('fix')) return '```python\n' + (opts.fix ?? GOOD_CODE) + '\n```'
      if (step === 'caption') return `Caption: Results for ${figId}.`
      throw new Error('unexpected label ' + label)
    },
    async completeJSON<T>(req: LLMRequest): Promise<T> {
      calls.push(req)
      const round = Number((req.label ?? '').match(/critic (\d+)/)?.[1] ?? 0)
      return (opts.critic ? opts.critic(round) : { critic_suggestions: 'No changes needed.', revised_description: 'No changes needed.' }) as T
    }
  }
  return { llm, calls }
}

let tmp: string
const stages: string[] = []
const warns: string[] = []

async function makeCtx(llm: LLMClient, plans: unknown[], rounds = 2): Promise<RunContext> {
  const paths = buildRunPaths(tmp, 'idea.md', 'experimental_log.md')
  await fs.mkdir(paths.rawMaterialsDir, { recursive: true })
  await fs.writeFile(paths.ideaFile, '# Idea\nA method.')
  await fs.writeFile(paths.experimentalLogFile, '# Log\nA=1, B=2')
  await fs.writeFile(path.join(paths.rawMaterialsDir, 'results.csv'), 'model,score\nA,1\nB,2\n')
  await fs.writeFile(paths.outlineFile, JSON.stringify({ plotting_plan: plans }))
  return {
    llm,
    signal: new AbortController().signal,
    paths,
    log: {
      info: () => undefined,
      warn: (m) => void warns.push(m),
      error: () => undefined,
      stage: (s, st, d) => void stages.push(`${s}:${st}:${d ?? ''}`)
    },
    settings: {
      provider: 'claude',
      researchCutoff: '2025-01',
      usePlotting: true,
      maxReflections: 1,
      plottingCriticRounds: rounds,
      concurrency: 2,
      // placeholder when Python is absent (e.g. CI): tests that actually render are skipped via itPy
      toolchain: { latex: null, python: PYTHON ?? 'python-not-installed' }
    }
  }
}

const plan = (id: string, type = 'plot') => ({
  figure_id: id,
  title: `Title ${id}`,
  plot_type: type,
  data_source: 'experimental_log.md',
  objective: 'Compare A and B',
  aspect_ratio: '4:3'
})

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'plotting-test-'))
  stages.length = 0
  warns.length = 0
})
afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true })
})

describe('runPython', () => {
  itPy('runs code and reports errors', async () => {
    const ok = await runPython(PYTHON!, 'print("hi")', { cwd: tmp })
    expect(ok).toMatchObject({ ok: true })
    expect(ok.stdout).toContain('hi')
    const bad = await runPython(PYTHON!, 'raise ValueError("nope")', { cwd: tmp })
    expect(bad.ok).toBe(false)
    expect(bad.stderr).toContain('nope')
    expect((await fs.readdir(tmp)).filter((f) => f.endsWith('.py'))).toHaveLength(0)
  })

  itPy('uses the Agg backend and kills on timeout', async () => {
    const r = await runPython(PYTHON!, 'import matplotlib; print(matplotlib.get_backend())', { cwd: tmp })
    expect(r.stdout.toLowerCase()).toContain('agg')
    const t = await runPython(PYTHON!, 'import time; time.sleep(30)', { cwd: tmp, timeoutMs: 500 })
    expect(t.ok).toBe(false)
    expect(t.stderr).toContain('Timed out')
  }, 30000) // starts real Python twice; slow when the whole suite runs in parallel

  it('reports a missing interpreter without throwing', async () => {
    const r = await runPython(path.join(tmp, 'no-such-python.exe'), 'print(1)', { cwd: tmp })
    expect(r.ok).toBe(false)
  })
})

describe('runPlottingAgent', () => {
  itPy('produces real PNGs end to end and writes plotting_results.json', async () => {
    const { llm, calls } = fakeLLM()
    const ctx = await makeCtx(llm, [plan('fig_one'), plan('fig_two', 'diagram')])
    const res = await runPlottingAgent(ctx)
    expect(res.map((r) => r.image_path)).toEqual(['figures/fig_one.png', 'figures/fig_two.png'])
    expect(res[0].caption).toBe('Results for fig_one.')
    for (const r of res) {
      const buf = await fs.readFile(path.join(ctx.paths.baseDir, r.image_path))
      expect(buf.subarray(1, 4).toString()).toBe('PNG')
    }
    const saved = JSON.parse(await fs.readFile(ctx.paths.plottingResultsFile, 'utf8'))
    expect(saved).toHaveLength(2)
    expect(saved[0].figure_id).toBe('fig_one')
    // critic got the rendered image and the role 'critic'
    // figures run in parallel, so pick fig_one's critic call by label, not by order
    const critic = calls.find((c) => c.label?.includes('fig_one') && c.label.includes('critic'))!
    expect(critic.role).toBe('critic')
    expect(critic.images?.[0]).toMatch(/fig_one\.png$/)
    // data file preview reached the model
    expect(calls.find((c) => c.label === 'plot fig_one: plan')!.prompt).toContain('results.csv')
    expect(stages.some((s) => s.startsWith('plotting:running:2/2'))).toBe(true)
    expect(stages.some((s) => s.includes(':done'))).toBe(false)
    expect(existsSync(path.join(ctx.paths.baseDir, 'figures', 'fig_one.candidate.png'))).toBe(false)
  }, 60000) // renders real matplotlib figures; slow when the whole suite runs in parallel

  itPy('feeds Python errors back for a fix and then succeeds', async () => {
    const { llm, calls } = fakeLLM({ code: () => BAD_CODE })
    const ctx = await makeCtx(llm, [plan('fig_fix')], 1)
    const res = await runPlottingAgent(ctx)
    expect(res).toHaveLength(1)
    const fixCall = calls.find((c) => c.label === 'plot fig_fix: fix 1')!
    expect(fixCall.prompt).toContain('boom')
    expect(fixCall.role).toBe('plotter')
  })

  itPy('drops a figure that keeps failing (with a warning) and keeps the others', async () => {
    const { llm, calls } = fakeLLM({ code: (id) => (id === 'fig_bad' ? BAD_CODE : GOOD_CODE), fix: BAD_CODE })
    const ctx = await makeCtx(llm, [plan('fig_bad'), plan('fig_ok')], 0)
    const res = await runPlottingAgent(ctx)
    expect(res.map((r) => r.image_path)).toEqual(['figures/fig_ok.png'])
    expect(calls.filter((c) => c.label?.startsWith('plot fig_bad: fix'))).toHaveLength(2)
    expect(warns.some((w) => w.includes('fig_bad'))).toBe(true)
    const saved = JSON.parse(await fs.readFile(ctx.paths.plottingResultsFile, 'utf8'))
    expect(saved).toHaveLength(1)
  })

  itPy('regenerates when the critic asks for changes, stops when satisfied', async () => {
    const { llm, calls } = fakeLLM({
      critic: (round) =>
        round === 1
          ? { critic_suggestions: 'Make bars blue', revised_description: 'Blue bars' }
          : { critic_suggestions: 'No changes needed.', revised_description: 'No changes needed.' }
    })
    const ctx = await makeCtx(llm, [plan('fig_crit')], 3)
    const res = await runPlottingAgent(ctx)
    expect(res).toHaveLength(1)
    expect(calls.filter((c) => c.label?.includes('critic'))).toHaveLength(2)
    expect(calls.some((c) => c.label === 'plot fig_crit: regen 1')).toBe(true)
    const saved = JSON.parse(await fs.readFile(ctx.paths.plottingResultsFile, 'utf8'))
    expect(saved[0].critic_history).toHaveLength(2)
  })

  it('returns [] and writes an empty results file when the plan is empty', async () => {
    const { llm } = fakeLLM()
    const ctx = await makeCtx(llm, [])
    expect(await runPlottingAgent(ctx)).toEqual([])
    expect(JSON.parse(await fs.readFile(ctx.paths.plottingResultsFile, 'utf8'))).toEqual([])
  })
})
