import { describe, it, expect } from 'vitest'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { runSectionWritingAgent, parseLatexResponse } from '../../src/engine/agents/section-writing'
import type { RunPaths } from '../../src/engine/types'
import type { LLMRequest, RunContext } from '../../src/engine/types'

const DOC = '\\documentclass{article}\n\\begin{document}\nHello\n\\end{document}'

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

async function makeCtx(answers: string[]) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'po-sw-'))
  const paths = buildRunPaths(base, 'idea.md', 'log.md')
  await fs.mkdir(paths.rawMaterialsDir, { recursive: true })
  await fs.mkdir(paths.figuresDir, { recursive: true })
  await fs.mkdir(paths.litOutputDir, { recursive: true })
  await fs.writeFile(paths.ideaFile, 'IDEA TEXT')
  await fs.writeFile(paths.experimentalLogFile, 'LOG TEXT')
  await fs.writeFile(paths.templateFile, 'TEMPLATE TEXT')
  await fs.writeFile(paths.guidelinesFile, 'GUIDELINES TEXT')
  await fs.writeFile(paths.outlineFile, '{"section_plan":[]}')
  await fs.writeFile(
    paths.citationMapFile,
    JSON.stringify({ Key1: { title: 'T1', authors: ['A', 'B', 'C', 'D'], year: 2020, abstract: 'ABS1' } })
  )
  await fs.writeFile(paths.figuresInfoFile, JSON.stringify([{ name: 'a.png', caption: 'Cap A' }, { name: 'b.pdf', caption: 'Cap B' }]))
  await fs.writeFile(path.join(paths.figuresDir, 'a.png'), 'x')
  await fs.writeFile(path.join(paths.figuresDir, 'b.pdf'), 'x')
  const requests: LLMRequest[] = []
  let i = 0
  const ctx = {
    llm: {
      complete: async (r: LLMRequest) => {
        requests.push(r)
        return answers[Math.min(i++, answers.length - 1)]
      },
      completeJSON: async () => ({})
    },
    log: { info() {}, warn() {}, error() {}, stage() {} },
    signal: new AbortController().signal,
    paths,
    settings: { concurrency: 3 }
  } as unknown as RunContext
  return { ctx, requests, paths }
}

describe('runSectionWritingAgent', () => {
  it('writes the raw draft from a fenced latex answer, attaching only raster figures', async () => {
    const { ctx, requests, paths } = await makeCtx(['Here you go\n```latex\n' + DOC + '\n```'])
    await runSectionWritingAgent(ctx)
    expect(await fs.readFile(paths.rawDraftFile, 'utf8')).toBe(DOC)
    expect(requests).toHaveLength(1)
    const r = requests[0]
    expect(r.role).toBe('writer')
    expect(r.images).toEqual([path.join(paths.figuresDir, 'a.png')])
    for (const t of ['IDEA TEXT', 'LOG TEXT', 'TEMPLATE TEXT', 'GUIDELINES TEXT', 'section_plan', 'Key: Key1', 'A, B, C et al. (2020)', 'ABS1', 'Filename: b.pdf', 'Caption: Cap A']) {
      expect(r.prompt).toContain(t)
    }
    expect(r.system).toContain('{cleveref}')
    expect(r.prompt).not.toMatch(/\{(outline_content|figures_content|template_content)\}/)
  })

  it('appends enabled skills to the writer system prompt', async () => {
    const { ctx, requests } = await makeCtx(['```latex\n' + DOC + '\n```'])
    ctx.settings.skills = [{ name: 'Humanizer', instructions: 'VARY SENTENCES' }]
    await runSectionWritingAgent(ctx)
    expect(requests[0].system).toContain('{cleveref}')
    expect(requests[0].system).toContain('### Skill: Humanizer')
    expect(requests[0].system).toContain('VARY SENTENCES')
  })

  it('retries once when the answer is not a document, then fails', async () => {
    const { ctx, requests } = await makeCtx(['nope'])
    await expect(runSectionWritingAgent(ctx)).rejects.toThrow()
    expect(requests).toHaveLength(2)
  })

  it('parseLatexResponse falls back to raw text', () => {
    expect(parseLatexResponse('abc')).toBe('abc')
  })
})
