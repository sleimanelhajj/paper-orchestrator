import { describe, it, expect, vi, beforeEach } from 'vitest'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import type { RunContext, StageId, StageStatus } from '../src/engine/types'

const calls: string[] = []

vi.mock('../src/engine/agents/outline', () => ({
  runOutlineAgent: vi.fn(async (ctx: RunContext) => {
    calls.push('outline')
    await fs.writeFile(ctx.paths.outlineFile, '{}')
  })
}))
vi.mock('../src/engine/agents/literature', () => ({
  runLiteratureAgent: vi.fn(async (ctx: RunContext) => {
    calls.push('literature')
    const d = ctx.paths.litOutputDir
    await fs.mkdir(d, { recursive: true })
    await fs.writeFile(path.join(d, 'outline_v1.json'), '{"v":1}')
    await fs.writeFile(path.join(d, 'updated_template.tex'), 'UPDATED')
    await fs.writeFile(path.join(d, 'references.bib'), '@misc{a,title={A}}')
    await fs.writeFile(path.join(d, 'citation_map.json'), '{}')
  })
}))
vi.mock('../src/engine/agents/plotting', () => ({
  runPlottingAgent: vi.fn(async (ctx: RunContext) => {
    calls.push('plotting')
    await fs.mkdir(path.join(ctx.paths.baseDir, 'figures'), { recursive: true })
    await fs.writeFile(path.join(ctx.paths.baseDir, 'figures', 'p1.png'), 'png')
    return [
      { image_path: 'figures/p1.png', caption: 'Plot one' },
      { image_path: 'figures/missing.png', caption: 'gone' }
    ]
  })
}))
vi.mock('../src/engine/agents/section-writing', () => ({
  runSectionWritingAgent: vi.fn(async (ctx: RunContext) => {
    calls.push('writing')
    await fs.writeFile(ctx.paths.rawDraftFile, '\\documentclass{article}')
  })
}))
vi.mock('../src/engine/agents/refinement', () => ({
  runRefinementAgent: vi.fn(async (ctx: RunContext) => {
    calls.push('refinement')
    const pdf = path.join(ctx.paths.refinementDir, 'final.pdf')
    await fs.writeFile(pdf, '%PDF-1.5')
    await fs.writeFile(path.join(ctx.paths.refinementDir, 'final.aux'), 'aux')
    return pdf
  })
}))

import { buildRunPaths, runPipeline } from '../src/engine/pipeline'

async function setup(python: string | null, withUserFigures = false) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'po-pipe-'))
  const tpl = path.join(root, 'tpl')
  await fs.mkdir(tpl)
  await fs.writeFile(path.join(tpl, 'template.tex'), 'TEMPLATE')
  await fs.writeFile(path.join(tpl, 'guidelines.md'), 'GUIDE')
  const base = path.join(root, 'run')
  const paths = buildRunPaths(base, 'idea.md', 'log.md')
  await fs.mkdir(paths.rawMaterialsDir, { recursive: true })
  await fs.writeFile(paths.ideaFile, 'idea')
  await fs.writeFile(paths.experimentalLogFile, 'log')
  if (withUserFigures) {
    await fs.mkdir(path.join(paths.rawMaterialsDir, 'figures'))
    await fs.writeFile(path.join(paths.rawMaterialsDir, 'figures', 'mine.png'), 'png')
  }
  const stages: [StageId, StageStatus][] = []
  const ctx: RunContext = {
    llm: { complete: async () => '', completeJSON: async () => ({}) as never },
    log: { info() {}, warn() {}, error() {}, stage: (s, st) => stages.push([s, st]) },
    signal: new AbortController().signal,
    paths,
    settings: {
      provider: 'claude',
      researchCutoff: '2026-12',
      usePlotting: true,
      maxReflections: 3,
      plottingCriticRounds: 3,
      concurrency: 3,
      toolchain: { latex: null, python }
    }
  }
  return { ctx, tpl, paths, stages }
}

describe('runPipeline', () => {
  beforeEach(() => {
    calls.length = 0
  })

  it('runs all stages in order and assembles outputs (with plotting)', async () => {
    const { ctx, tpl, paths, stages } = await setup('python')
    const pdf = await runPipeline(ctx, tpl)
    expect(pdf).toBe(paths.finalPdf)
    expect(calls[0]).toBe('outline')
    expect(calls.slice(1, 3).sort()).toEqual(['literature', 'plotting'])
    expect(calls.slice(3)).toEqual(['writing', 'refinement'])
    expect(await fs.readFile(paths.finalPdf, 'utf8')).toBe('%PDF-1.5')
    expect(await fs.readFile(paths.templateFile, 'utf8')).toBe('UPDATED')
    expect(JSON.parse(await fs.readFile(paths.figuresInfoFile, 'utf8'))).toEqual([{ name: 'p1.png', caption: 'Plot one' }])
    const finalFiles = await fs.readdir(paths.finalTexDir)
    expect(finalFiles).toContain('final.pdf')
    expect(finalFiles).not.toContain('final.aux')
    expect(stages).toContainEqual(['finalize', 'done'])
  })

  it('uses the user figures and skips plotting when python is missing', async () => {
    const { ctx, tpl, paths, stages } = await setup(null, true)
    await runPipeline(ctx, tpl)
    expect(calls).not.toContain('plotting')
    expect(stages).toContainEqual(['plotting', 'skipped'])
    expect(JSON.parse(await fs.readFile(paths.figuresInfoFile, 'utf8'))).toEqual([{ name: 'mine.png', caption: '' }])
  })

  it('fails clearly when the idea file is missing', async () => {
    const { ctx, tpl, paths } = await setup(null)
    await fs.rm(paths.ideaFile)
    await expect(runPipeline(ctx, tpl)).rejects.toThrow(/Missing idea file/)
  })
})
