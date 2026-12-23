import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { promises as fs } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { runReview, validateReview } from '../../src/engine/agents/review'
import { checkDraft } from '../../src/engine/agents/review-grounding'
import { type ScholarPaper } from '../../src/engine/scholar'
import type { LLMRequest, Logger } from '../../src/engine/types'
import type { ReviewOptions } from '../../src/shared/ipc'
import { helpRequest, GUIDES } from '../../src/shared/help'
import { reviewTeamAnswer } from '../review-team-fixture'

const options: ReviewOptions = {
  topic: 'Health & equity <script>bad</script>', focus: 'Compare methods', fromYear: 2020,
  researchCutoff: '2024-06', maxSources: 10
}
const paper: ScholarPaper = {
  source: 's2', title: 'Realistic test & example', abstract: 'Study summary.', year: 2024, publicationDate: '2024-06-30',
  authors: ['A Researcher'], venue: 'Journal', doi: '10.1000/example', citationCount: 10
}
const draft = { sections: [{ heading: 'Findings', paragraphs: [
  { text: 'A <b>structured</b> comparison', sources: [1, 1], support: [{source: 1, quote: 'Study summary.'}] },
  { text: 'Invalid citation', sources: [42] }
] }] }
let dir: string
beforeEach(async () => { dir = await fs.mkdtemp(join(tmpdir(), 'po-review-')) })
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }) })

function setup(queries = ['query', 'QUERY', 'second'], selected = [1, 1, 3, 90], written: unknown = draft, checked?: unknown) {
  const calls: LLMRequest[] = []
  const ctl = new AbortController()
  const llm = {
    complete: vi.fn(async () => { throw new Error('Unexpected text call') }),
    async completeJSON<T>(req: LLMRequest) {
      calls.push(req)
      if (req.label === 'literature: filter results') return { selected } as T
      if (req.label === 'Synthesize the literature') return written as T
      if (req.label === 'Check source coverage and revise') return (checked ?? { sections: JSON.parse(req.prompt).draft }) as T
      return reviewTeamAnswer(req, queries) as T
    }
  }
  const search = vi.fn(async (_query: string): Promise<{ papers: ScholarPaper[]; error?: string }> => ({ papers: [
    paper, { ...paper, doi: '10.1000/another' },
    { ...paper, title: 'Duplicate DOI', doi: '10.1000/EXAMPLE' },
    { ...paper, title: 'Old study', year: 2018, publicationDate: '2018', doi: undefined },
    { ...paper, title: 'Late study', publicationDate: '2024-07-01', doi: undefined },
    { ...paper, title: 'Unavailable', abstract: '', doi: undefined },
    { ...paper, title: 'Other article', doi: undefined, source: 'openalex' }
  ] }))
  const log: Logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), stage: vi.fn() }
  return { calls, ctl, llm, search, log, signal: ctl.signal, runDir: dir, apiKey: 'secret-test-key' }
}

describe('standalone narrative review', () => {
  it('coordinates independent agents, deduplicates sources and writes safe, traceable results without paper inputs', async () => {
    const ctx = setup()
    const html = await runReview(options, ctx)
    expect(html).toBe(join(dir, 'review.html'))
    expect(ctx.calls.map(c => [c.role, c.label])).toEqual([
      ['planner', 'Supervisor · Set research brief'],
      ['researcher', 'Search · Core studies'],
      ['researcher', 'Search · Methods and comparisons'],
      ['researcher', 'Search · Counterevidence'],
      ['researcher', 'literature: filter results'],
      ['researcher', 'Evidence · findings and counterevidence'],
      ['researcher', 'Methods · study design and validity'],
      ['critic', 'Gaps · limitations and open questions'],
      ['planner', 'Supervisor · Reconcile specialist reports'],
      ['writer', 'Synthesize the literature'],
      ['critic', 'Check source coverage and revise'],
      ['planner', 'Supervisor · Review final claims']
    ])
    const payload = (label: string) => JSON.parse(ctx.calls.find(c => c.label === label)!.prompt)
    const { reports } = payload('Supervisor · Reconcile specialist reports')
    expect(reports.map((r: { specialist: string }) => r.specialist)).toEqual(['evidence', 'methods', 'gaps'])
    expect(payload('Synthesize the literature').guidance.reports).toEqual(reports)
    const audit = payload('Check source coverage and revise')
    expect(audit.checks).toBe('Check the attribution of each finding.')
    expect(audit).not.toHaveProperty('guidance')
    expect(audit).not.toHaveProperty('reports')
    expect(payload('Supervisor · Review final claims').claims).toHaveLength(1)
    expect(ctx.search).toHaveBeenCalledTimes(2)
    expect(ctx.search).toHaveBeenCalledWith('query', expect.objectContaining({ apiKey: ctx.apiKey, cutoff: '2024-06' }))
    expect(JSON.stringify(ctx.calls)).not.toContain(ctx.apiKey)
    const read = (name: string): Promise<string> => fs.readFile(join(dir, name), 'utf8')
    const report = await read('review.html')
    expect(report).toContain('&lt;script&gt;')
    expect(report).not.toContain('<script>')
    expect(report).not.toContain('Invalid citation')
    expect(report).toContain('href="#ref-1"')
    expect(report).toContain('https://doi.org/10.1000/example')
    expect(report).toContain('Additional reading')
    expect(await read('review.md')).toContain('## Findings')
    const sources = JSON.parse(await read('sources.json'))
    expect(sources.map((s: {paper: ScholarPaper}) => s.paper.title)).toEqual([paper.title, 'Other article'])
    expect(await read('references.bib')).toContain(sources[0].key)
    expect(JSON.parse(await read('search.json')).records).toHaveLength(3)
    expect(await read('search.json')).not.toContain(ctx.apiKey)
    expect((await fs.readdir(dir)).sort()).toEqual([
      'claims.json', 'evidence.json', 'evidence.txt', 'references.bib', 'review-team.json', 'review.docx', 'review.html', 'review.md', 'search.json', 'sources.json'
    ])
    const team = JSON.parse(await read('review-team.json'))
    expect(team.results).toEqual({ collected: 2, abstracts: 2, cited: 1, sections: 1, paragraphs: 1, omitted: 1 })
    for (const role of ['supervisor', 'search', 'readers', 'methods', 'evidence', 'gaps', 'writer', 'critic', 'verification']) {
      expect(team.team[role].status).toBe('done')
      expect(team.events).toContainEqual(expect.objectContaining({ agent: role, status: 'running' }))
    }
    expect(JSON.stringify(team)).not.toContain(ctx.apiKey)
    expect(JSON.stringify(team)).not.toContain(options.topic)
    expect(JSON.parse(await read('claims.json'))).toEqual([
      { heading: 'Findings', paragraphs: [{ text: 'A <b>structured</b> comparison', sources: [1], support: [{source: 1, location: 'Abstract', quote: 'Study summary.'}] }] }
    ])
    expect(await read('evidence.txt')).toContain('Abstract only')
    expect(ctx.log.stage).toHaveBeenCalledWith('finalize', 'done', expect.any(String))
  })

  it.each(['paper','thesis'] as const)('writes and audits an editable %s draft with cited references only', async format => {
    const response = { sections: [{ heading: 'Findings & evidence', paragraphs: [{
      text: 'The studies agree.', sources: [2], support: [{ source: 2, quote: paper.abstract }]
    }] }] }
    const ctx = setup(['question'], [1,3], draft, response)
    await runReview({ ...options, topic: 'Write a literature review for my thesis.', reviewFormat: format }, ctx)
    expect(ctx.calls.find(c => c.role === 'writer')?.system).toContain(format === 'thesis' ? 'chapter for a thesis' : 'Related Work section')
    const audit = ctx.calls.find(c => c.label === 'Check source coverage and revise')!
    expect(JSON.parse(audit.prompt).draft[0].paragraphs[0].sources).toEqual([1])
    const read = (name: string) => fs.readFile(join(dir, name), 'utf8')
    const articles = JSON.parse(await read('sources.json'))
    expect(articles[0]).toMatchObject({ id: 1, paper: { title: 'Other article' } })
    expect(JSON.parse(await read('claims.json'))[0].paragraphs[0].support[0].source).toBe(1)
    const latex = await read('review.tex')
    expect(latex).toContain(format === 'thesis' ? '\\chapter{Literature review}' : '\\section{Related work}')
    expect(latex).toContain('Findings \\& evidence')
    expect(latex).toContain('~\\cite{' + articles[0].key + '}.')
    expect(await read('references.bib')).toContain(articles[0].key)
    expect(await read('references.bib')).not.toContain(articles[1].key)
    expect(await read('review.md')).toContain('The studies agree. [1]')
    expect(await read('review.md')).not.toContain('Additional reading')
    expect(await read('review.html')).toContain('Source passages (1)')
    expect((await fs.readFile(join(dir, 'review.docx'))).subarray(0,2).toString()).toBe('PK')
  })

  it('refuses to synthesize from empty or unavailable sources', async () => {
    const ctx = setup()
    ctx.search.mockResolvedValue({ papers: [], error: 'rate limited' })
    await expect(runReview(options, ctx)).rejects.toThrow(/search services/i)
    expect(ctx.calls.map(c => c.label)).toEqual(['Supervisor · Set research brief', 'Search · Core studies',
      'Search · Methods and comparisons', 'Search · Counterevidence'])
    expect(await fs.readdir(dir)).toEqual(['search.json'])
  })

  it('stops before searching when cancelled', async () => {
    const ctx = setup()
    ctx.ctl.abort()
    await expect(runReview(options, ctx)).rejects.toThrow(/cancelled/i)
    expect(ctx.search).not.toHaveBeenCalled()
    expect(ctx.calls).toHaveLength(0)
  })

  it('rejects ungrounded results after retry and keeps the source files', async () => {
    const ctx = setup(['a'], [1], {})
    await expect(runReview(options, ctx)).rejects.toThrow(/usable citations/)
    expect(ctx.calls.filter(c => c.role === 'writer')).toHaveLength(2)
    expect(await fs.readdir(dir)).toContain('references.bib')
    expect(await fs.readdir(dir)).not.toContain('review.html')
  })

  it('rejects mismatched IDs, missing citations and inline model references', () => {
    const paragraphs = [{ text: 'One', sources: [] }, { text: 'Two', sources: [0] }, { text: 'Bad [77]', sources: [1] },
      { text: '\\cite{Fake}', sources: [1] }, { text: 'X', sources: [1,2] }, { text: 'Y', sources: ['1'] }]
    const items = paragraphs.map(p => ({ ...p, support: [{source: 1, quote: paper.abstract}] }))
    expect(checkDraft({sections:[{ heading: 'Check', paragraphs: items }]},
      [{ passages: [{ text: paper.abstract, location: 'Abstract' }] }]).sections).toEqual([])
  })

  it('validates all filters before any model call', () => {
    for (const bad of [{ topic:' ' }, {fromYear:2025}, {maxSources:10000}, {researchCutoff:'2026-13'}, {focus:'x'.repeat(3001)}])
      expect(() => validateReview({ ...options, ...bad } as ReviewOptions)).toThrow()
    expect(validateReview({ ...options, fromYear: undefined }).topic).toBe(options.topic)
  })
})

describe('Help Center', () => {
  it('grounds on local instructions using only the submitted question', () => {
    const req = helpRequest('  Where are my results? ')
    expect(req.role).toBe('fast')
    expect(req.prompt).toBe('Where are my results?')
    expect(req.images).toBeUndefined()
    for (const guide of GUIDES) expect(req.system).toContain(guide.body)
    expect(req.system).toContain('review.html')
    expect(req.system).toContain('final_paper.pdf')
    expect(() => helpRequest(' ')).toThrow()
    expect(() => helpRequest('x'.repeat(1201))).toThrow()
  })
})
