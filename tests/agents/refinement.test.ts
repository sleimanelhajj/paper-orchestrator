import { describe, it, expect } from 'vitest'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { runRefinementAgent, parseWorklogAndLatex } from '../../src/engine/agents/refinement'
import { buildRunPaths } from '../../src/engine/pipeline'
import type { LLMClient, LLMRequest, RunContext } from '../../src/engine/types'

async function setup(maxReflections: number, llm: LLMClient): Promise<RunContext> {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'po-ref-'))
  const paths = buildRunPaths(base, 'idea.md', 'log.md')
  await fs.mkdir(paths.refinementDir, { recursive: true })
  await fs.mkdir(paths.litOutputDir, { recursive: true })
  await fs.mkdir(paths.rawMaterialsDir, { recursive: true })
  await fs.mkdir(paths.latexDir, { recursive: true })
  await fs.writeFile(path.join(paths.refinementDir, 'raw_draft_paper.tex'), 'DRAFT0')
  await fs.writeFile(paths.guidelinesFile, 'guidelines')
  await fs.writeFile(paths.experimentalLogFile, 'log')
  await fs.writeFile(paths.citationMapFile, '{}')
  return {
    llm,
    log: { info() {}, warn() {}, error() {}, stage() {} },
    signal: new AbortController().signal,
    paths,
    settings: {
      provider: 'claude', researchCutoff: '2024-01', usePlotting: false, maxReflections,
      plottingCriticRounds: 1, concurrency: 3, toolchain: { latex: null, python: null }
    }
  }
}

/** Stub compiler: ok unless the tex contains BROKEN. */
function stubCompile() {
  const compiled: string[] = []
  return {
    compiled,
    compile: async (texPath: string) => {
      const tex = await fs.readFile(texPath, 'utf8')
      compiled.push(path.basename(texPath))
      const pdfPath = texPath.replace(/\.tex$/, '.pdf')
      if (tex.includes('BROKEN')) return { ok: false, pdfPath, log: 'log', errors: ['! Undefined control sequence. (line 3)'] }
      await fs.writeFile(pdfPath, `%PDF-1.4\n/Type /Page\n${tex}`)
      return { ok: true, pdfPath, log: 'log', errors: [] }
    }
  }
}

/** Fake LLM. `scores` is consumed one per review (each review = 3 ensemble calls + 1 meta). */
function fakeLLM(scores: Array<{ overall: number; quality?: number }>, opts: { fixTo?: string } = {}) {
  let reviewIdx = -1
  const calls: LLMRequest[] = []
  let round = 0
  const review = (n: number) => ({ Overall: n, Quality: scores[Math.max(0, reviewIdx)].quality ?? 3, Clarity: 3, Weaknesses: ['w'] })
  const llm: LLMClient = {
    async complete(req) {
      calls.push(req)
      if (req.label?.startsWith('fix LaTeX')) return '```latex\n' + (opts.fixTo ?? 'FIXED') + '\n```'
      if (req.label?.startsWith('refinement round')) {
        round++
        return '```json\n{"actions_taken":["x"]}\n```\n```latex\nDRAFT' + round + '\n```'
      }
      return '```latex\nFORMATTED\n```'
    },
    async completeJSON<T>(req: LLMRequest): Promise<T> {
      calls.push(req)
      if (req.label?.startsWith('review ') && req.label.includes('(1/')) reviewIdx++
      if (req.label?.startsWith('formatting')) return { figure_and_tables: {}, other_issues: [] } as T
      const s = scores[Math.min(reviewIdx, scores.length - 1)]
      return review(s.overall) as T
    }
  }
  return { llm, calls }
}

describe('parseWorklogAndLatex', () => {
  it('splits json and latex blocks', () => {
    const r = parseWorklogAndLatex('```json\n{"a":1}\n```\n```latex\n\\documentclass{article}\n```')
    expect(r.worklog).toEqual({ a: 1 })
    expect(r.latex).toBe('\\documentclass{article}')
  })
})

describe('runRefinementAgent', () => {
  it('gives skills to the refinement rewrite but not to critic calls', async () => {
    const { llm, calls } = fakeLLM([{ overall: 5 }, { overall: 6 }])
    const ctx = await setup(1, llm)
    ctx.settings.skills = [{ name: 'Humanizer', instructions: 'VARY SENTENCES' }]
    await runRefinementAgent(ctx, { compile: stubCompile().compile })
    const rewrite = calls.filter((c) => c.label?.startsWith('refinement round'))
    expect(rewrite.length).toBeGreaterThan(0)
    for (const c of rewrite) expect(c.system).toContain('VARY SENTENCES')
    const critics = calls.filter((c) => c.role === 'critic')
    expect(critics.length).toBeGreaterThan(0)
    for (const c of critics) expect(JSON.stringify(c)).not.toContain('VARY SENTENCES')
  })

  it('accepts improving rounds and returns the final pdf', async () => {
    const { llm } = fakeLLM([{ overall: 5 }, { overall: 6 }, { overall: 7 }])
    const ctx = await setup(2, llm)
    const sc = stubCompile()
    const pdf = await runRefinementAgent(ctx, { compile: sc.compile })
    expect(path.basename(pdf)).toBe('final_refined_paper.pdf')
    const tex = await fs.readFile(path.join(ctx.paths.refinementDir, 'final_refined_paper.tex'), 'utf8')
    expect(tex).toBe('DRAFT2')
    expect(sc.compiled).toEqual(['initial_draft.tex', 'refined_paper_v1.tex', 'refined_paper_v2.tex'])
    const wl = JSON.parse(await fs.readFile(path.join(ctx.paths.refinementDir, 'content_refinement_worklog.json'), 'utf8'))
    expect(wl.v1.outcome).toBe('ACCEPTED_SCORE_INCREASE')
  })

  it('reverts to the last good version when the score drops and stops', async () => {
    const { llm } = fakeLLM([{ overall: 6 }, { overall: 7 }, { overall: 4 }])
    const ctx = await setup(3, llm)
    const sc = stubCompile()
    await runRefinementAgent(ctx, { compile: sc.compile })
    const tex = await fs.readFile(path.join(ctx.paths.refinementDir, 'final_refined_paper.tex'), 'utf8')
    expect(tex).toBe('DRAFT1')
    expect(sc.compiled).not.toContain('refined_paper_v3.tex')
    const wl = JSON.parse(await fs.readFile(path.join(ctx.paths.refinementDir, 'content_refinement_worklog.json'), 'utf8'))
    expect(wl.v2.outcome).toBe('REJECTED_SCORE_DECREASE')
  })

  it('fixes compile errors of the first draft with the writer', async () => {
    const { llm, calls } = fakeLLM([{ overall: 5 }], { fixTo: 'GOOD' })
    const ctx = await setup(0, llm)
    await fs.writeFile(path.join(ctx.paths.refinementDir, 'raw_draft_paper.tex'), 'BROKEN')
    const sc = stubCompile()
    await runRefinementAgent(ctx, { compile: sc.compile })
    expect(calls.find((c) => c.label?.startsWith('fix LaTeX'))?.role).toBe('writer')
    expect(await fs.readFile(path.join(ctx.paths.refinementDir, 'final_refined_paper.tex'), 'utf8')).toBe('GOOD')
  })

  it('throws with LaTeX errors when the first draft cannot be fixed', async () => {
    const { llm } = fakeLLM([{ overall: 5 }], { fixTo: 'STILL BROKEN' })
    const ctx = await setup(1, llm)
    await fs.writeFile(path.join(ctx.paths.refinementDir, 'raw_draft_paper.tex'), 'BROKEN')
    await expect(runRefinementAgent(ctx, { compile: stubCompile().compile })).rejects.toThrow(/Undefined control sequence/)
  })

  it('keeps the previous version when a round does not compile', async () => {
    const { llm } = fakeLLM([{ overall: 5 }, { overall: 7 }], { fixTo: 'BROKEN AGAIN' })
    const ctx = await setup(1, llm)
    // make the refinement output uncompilable by wrapping compile
    const sc = stubCompile()
    const compile = async (p: string) => {
      if (path.basename(p).startsWith('refined_paper')) return { ok: false, pdfPath: p.replace('.tex', '.pdf'), log: '', errors: ['! boom'] }
      return sc.compile(p)
    }
    await runRefinementAgent(ctx, { compile })
    expect(await fs.readFile(path.join(ctx.paths.refinementDir, 'final_refined_paper.tex'), 'utf8')).toBe('DRAFT0')
  })
})
