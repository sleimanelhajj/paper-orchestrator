import { describe, it, expect } from 'vitest'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { runOutlineAgent } from '../../src/engine/agents/outline'
import type { RunPaths } from '../../src/engine/types'
import type { LLMRequest, RunContext } from '../../src/engine/types'

function buildRunPaths(baseDir: string, idea: string, log: string): RunPaths {
  const rawMaterialsDir = path.join(baseDir, 'raw_materials')
  const latexDir = path.join(baseDir, 'latex_writeup')
  const figuresDir = path.join(latexDir, 'figures')
  const litOutputDir = path.join(baseDir, 'literature_agent_output')
  return {
    baseDir, rawMaterialsDir, ideaFile: path.join(rawMaterialsDir, idea), experimentalLogFile: path.join(rawMaterialsDir, log),
    latexDir, templateFile: path.join(latexDir, 'template.tex'), guidelinesFile: path.join(latexDir, 'guidelines.md'),
    figuresDir, figuresInfoFile: path.join(figuresDir, 'info.json'), outlineFile: path.join(baseDir, 'outline.json'),
    litOutputDir, citationMapFile: path.join(litOutputDir, 'citation_map.json'), plottingResultsFile: path.join(baseDir, 'plotting_results.json'),
    rawDraftFile: path.join(latexDir, 'raw_draft_paper.tex'), refinementDir: path.join(baseDir, 'content_refinement_workdir'),
    finalPdf: path.join(baseDir, 'final_paper.pdf'), finalTexDir: path.join(baseDir, 'final_latex')
  }
}

async function makeCtx(llmImpl: (r: LLMRequest) => unknown) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'po-outline-'))
  const paths = buildRunPaths(base, 'idea.md', 'log.md')
  await fs.mkdir(paths.rawMaterialsDir, { recursive: true })
  await fs.mkdir(paths.latexDir, { recursive: true })
  await fs.writeFile(paths.ideaFile, 'IDEA TEXT')
  await fs.writeFile(paths.experimentalLogFile, 'LOG TEXT')
  await fs.writeFile(paths.templateFile, '\\section{Introduction}')
  await fs.writeFile(paths.guidelinesFile, 'GUIDELINES TEXT')
  const requests: LLMRequest[] = []
  const stages: string[] = []
  const ctx = {
    llm: {
      complete: async () => '',
      completeJSON: async (r: LLMRequest) => {
        requests.push(r)
        return llmImpl(r)
      }
    },
    log: { info() {}, warn() {}, error() {}, stage: (s: string, st: string) => stages.push(`${s}:${st}`) },
    signal: new AbortController().signal,
    paths,
    settings: { researchCutoff: '2024-10' }
  } as unknown as RunContext
  return { ctx, requests, stages, paths }
}

describe('runOutlineAgent', () => {
  it('writes outline.json using the planner role with filled placeholders', async () => {
    const outline = { plotting_plan: [], intro_related_work_plan: {}, section_plan: [] }
    const { ctx, requests, stages, paths } = await makeCtx(() => outline)
    await runOutlineAgent(ctx)
    expect(JSON.parse(await fs.readFile(paths.outlineFile, 'utf8'))).toEqual(outline)
    expect(requests).toHaveLength(1)
    const r = requests[0]
    expect(r.role).toBe('planner')
    expect(r.label).toBe('outline')
    expect(r.system).toContain('2024-10')
    expect(r.system).not.toMatch(/\{cutoff_date\}|\{\{|\}\}/)
    expect(r.system).toContain('\\section{...}')
    expect(r.system).toContain('"plotting_plan"')
    expect(r.prompt).toContain('IDEA TEXT')
    expect(r.prompt).toContain('LOG TEXT')
    expect(r.prompt).toContain('GUIDELINES TEXT')
    expect(r.prompt).toContain('\\section{Introduction}')
    expect(stages.every((s) => s.endsWith(':running'))).toBe(true)
  })

  it('rejects non-object answers', async () => {
    const { ctx } = await makeCtx(() => [1, 2])
    await expect(runOutlineAgent(ctx)).rejects.toThrow()
  })
})
