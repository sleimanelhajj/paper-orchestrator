import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runLiteratureAgent, collectSearchTasks } from '../../src/engine/agents/literature'
import { configureScholarTiming } from '../../src/engine/scholar'
import { buildRunPaths } from '../../src/engine/pipeline'
import type { LLMClient, LLMRequest, RunContext } from '../../src/engine/types'

const OUTLINE = {
  intro_related_work_plan: {
    introduction_strategy: { search_directions: ['diffusion models'], hook_hypothesis: 'h', problem_gap_hypothesis: 'gap' },
    related_work_strategy: {
      subsections: [{ subsection_title: 'Sampling', limitation_search_queries: ['fast sampling'], sota_investigation_mission: 'm', limitation_hypothesis: 'l' }]
    }
  },
  section_plan: [
    { section_title: 'Method', subsections: [{ subsection_title: 'Backbone', content_bullets: ['b'], citation_hints: ['the Transformer paper'] }] }
  ]
}

const S2 = {
  data: [
    { title: 'Attention Is All You Need', year: 2017, publicationDate: '2017-06-12', abstract: 'Transformers.', authors: [{ name: 'Ashish Vaswani' }], citationCount: 100000, venue: 'NeurIPS' },
    { title: 'Attention Is All You Need Revisited', year: 2018, publicationDate: '2018-01-01', abstract: 'Again.', authors: [{ name: 'Bob Vaswani' }], citationCount: 50, venue: 'ICLR' },
    { title: 'Future Work', year: 2035, publicationDate: '2035-01-01', abstract: 'Too new.', authors: [{ name: 'Z Z' }], citationCount: 1 }
  ]
}

let dir: string
let ctx: RunContext
let warnings: string[]
let s2Calls: number

function makeLLM(): LLMClient {
  const handle = (req: LLMRequest): unknown => {
    if (req.prompt.includes('keyword queries')) return { queries: ['q one', 'q two'] }
    // Selection prompts: pick every listed candidate.
    const idx = [...req.prompt.matchAll(/^\[(\d+)\]/gm)].map((m) => ({ index: Number(m[1]), reason: 'r' }))
    return { selected: idx }
  }
  return {
    async complete(req) {
      return (
        '```latex\n\\documentclass{article}\n\\begin{document}\nIntro \\cite{Vaswani2017AttentionAll,Bogus2020Fake}. Also \\cite{Bogus2020Fake}.\n\\end{document}\n```'
      )
    },
    async completeJSON(req) {
      return handle(req) as never
    }
  }
}

beforeEach(async () => {
  configureScholarTiming({ s2IntervalMs: 1, s2KeyedIntervalMs: 1, openAlexIntervalMs: 1, retryBaseMs: 5, maxRetries: 3 })
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lit-'))
  const paths = buildRunPaths(dir, 'idea.md', 'log.md')
  await fs.mkdir(paths.rawMaterialsDir, { recursive: true })
  await fs.mkdir(paths.latexDir, { recursive: true })
  await fs.writeFile(paths.ideaFile, 'idea')
  await fs.writeFile(paths.experimentalLogFile, 'log')
  await fs.writeFile(paths.templateFile, '\\documentclass{article}\\begin{document}\\end{document}')
  await fs.writeFile(paths.guidelinesFile, 'g')
  await fs.writeFile(paths.outlineFile, JSON.stringify(OUTLINE))
  warnings = []
  s2Calls = 0
  ctx = {
    llm: makeLLM(),
    log: { info() {}, warn: (m) => warnings.push(m), error() {}, stage() {} },
    signal: new AbortController().signal,
    paths,
    settings: { sources: { indexes: ['s2', 'openalex'] }, provider: 'claude', researchCutoff: '2024-06', usePlotting: false, maxReflections: 1, plottingCriticRounds: 1, concurrency: 3, toolchain: { latex: null, python: null } }
  }
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await fs.rm(dir, { recursive: true, force: true })
})

function stubS2(opts: { fail429Once?: boolean } = {}): void {
  let first = true
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      s2Calls++
      if (opts.fail429Once && first) {
        first = false
        return new Response('{}', { status: 429, headers: { 'retry-after': '0' } })
      }
      return new Response(JSON.stringify(S2), { status: 200 })
    })
  )
}

describe('collectSearchTasks', () => {
  it('collects intro, related work and targeted tasks', () => {
    const t = collectSearchTasks(OUTLINE)
    expect(t.map((x) => x.searchType)).toEqual(['exploration', 'exploration', 'targeted'])
    expect(t[1].section).toBe('Related Work: Sampling')
  })
})

describe('runLiteratureAgent', () => {
  it('writes the four output files with cutoff filtering, unique keys and sanitized citations', async () => {
    stubS2({ fail429Once: true })
    await runLiteratureAgent(ctx)
    const out = ctx.paths.litOutputDir
    for (const f of ['outline_v1.json', 'updated_template.tex', 'references.bib', 'citation_map.json']) {
      await expect(fs.access(path.join(out, f))).resolves.toBeUndefined()
    }
    const map = JSON.parse(await fs.readFile(ctx.paths.citationMapFile, 'utf8'))
    const keys = Object.keys(map)
    expect(keys.sort()).toEqual(['Vaswani2017AttentionAll', 'Vaswani2018AttentionAll'].sort())
    expect(JSON.stringify(map)).not.toContain('Future Work')
    expect(map.Vaswani2017AttentionAll.abstract).toBe('Transformers.')

    const bib = await fs.readFile(path.join(out, 'references.bib'), 'utf8')
    const bibKeys = [...bib.matchAll(/^@\w+\{([^,]+),/gm)].map((m) => m[1])
    expect(new Set(bibKeys).size).toBe(bibKeys.length)
    expect(bibKeys.sort()).toEqual(keys.sort())

    const tex = await fs.readFile(path.join(out, 'updated_template.tex'), 'utf8')
    expect(tex).toContain('\\cite{Vaswani2017AttentionAll}')
    expect(tex).not.toContain('Bogus2020Fake')

    const outline = JSON.parse(await fs.readFile(path.join(out, 'outline_v1.json'), 'utf8'))
    expect(outline.intro_related_work_plan.introduction_strategy.citation_candidates).toContain('Vaswani2017AttentionAll')
    expect(outline.section_plan[0].subsections[0].citation_hints).toBeUndefined()
    expect(outline.section_plan[0].subsections[0].citation_candidates.length).toBe(1)
    expect(s2Calls).toBeGreaterThan(3) // includes the retried 429
  })

  it('still writes all four files when the scholarly APIs are unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    await runLiteratureAgent(ctx)
    expect(JSON.parse(await fs.readFile(ctx.paths.citationMapFile, 'utf8'))).toEqual({})
    await expect(fs.access(path.join(ctx.paths.litOutputDir, 'references.bib'))).resolves.toBeUndefined()
    expect(warnings.some((w) => /search failed/i.test(w))).toBe(true)
  })
})
