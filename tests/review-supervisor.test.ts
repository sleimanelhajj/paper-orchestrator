import { expect, it, vi } from 'vitest'
import { ReviewCheckpoint } from '../src/engine/agents/review-checkpoint'
import type { ReviewSection } from '../src/engine/agents/review-report'
import type { SpecialistReport } from '../src/engine/agents/review-specialists'
import { reconcile, reviewBrief, signOff } from '../src/engine/agents/review-supervisor'
import { ProviderLimitError } from '../src/engine/llm/errors'
import { CancelledError, type LLMRequest } from '../src/engine/types'
import type { ReviewOptions } from '../src/shared/ipc'

const question = { topic: 'How variable are cycling times?', focus: 'Commuting' }
const options: ReviewOptions = { ...question, maxSources: 10, researchCutoff: '2025-01', localOnly: true, pdfFolders: ['private-folder'] }
const brief = 'Compare routes and consider sampling bias.'
const quote = 'On route A, 35 commuters were observed during the morning rush.'
const sources = [
  { id: 7, title: 'Route A', access: 'Full text', passages: [{ location: 'Page 3', text: quote }] },
  { id: 8, title: 'Title only', passages: [] },
  { id: 11, title: 'Route B', access: 'Abstract only', passages: [{ location: 'Abstract', text: 'No comparison was possible.' }] }
]
const paragraph = (text: string) => ({ text, sources: [7], support: [{ source: 7, location: 'Page 3', quote }] })
const chapters: ReviewSection[] = [
  { heading: 'Methods', paragraphs: [paragraph('The study observed 35 riders.'), paragraph('The route was A.')] },
  { heading: 'Outcomes', paragraphs: [paragraph('Travel was twice as fast.')] },
  { heading: 'Limitations', paragraphs: [paragraph('The study focused on morning rush hour.')] }
]
const reports: SpecialistReport[] = [{ specialist: 'methods', findings: [chapters[0].paragraphs[0]] }]
const assignment = { direction: 'Compare routes.', checks: 'Check samples.', priorities: [7, 11] }
const approved = { keep: [1, 2, 3, 4], omit: [] }

function fixture(reply: (call: number, req: LLMRequest) => unknown) {
  const calls: LLMRequest[] = []
  const ctl = new AbortController()
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), stage: vi.fn(), agent: vi.fn(), checkpoint: vi.fn(async () => {}) }
  const llm = {
    complete: vi.fn(),
    async completeJSON<T>(req: LLMRequest): Promise<T> {
      calls.push(req)
      return await reply(calls.length, req) as T
    }
  }
  const ctx = { llm, log, signal: ctl.signal }
  const checkpoint = new ReviewCheckpoint('unused', options)
  checkpoint.save = vi.fn(async () => {})
  const plan = (input = reports) => reconcile(question, brief, sources, input, ctx, checkpoint)
  const audit = (input = chapters) => signOff(question, input, sources, ctx, checkpoint)
  return { calls, ctl, ctx, checkpoint, plan, audit }
}

it('repairs an unusable brief once, retaining the local-only scope without forwarding folder paths', async () => {
  const { ctx, calls } = fixture(i => i === 1 ? { brief: ' ' } : { brief })
  expect(await reviewBrief(options, { summary: 'Route A' }, false, ctx)).toBe(brief)
  expect(calls).toHaveLength(2)
  expect(calls[1].role).toBe('planner')
  expect(calls[1].system).toContain('Repair')
  expect(calls[1].prompt).toBe(calls[0].prompt)
  expect(calls[1].prompt).not.toContain('private-folder')
  expect(JSON.parse(calls[1].prompt)).toMatchObject({ ...question, supervisor: 'brief', web: false, context: { summary: 'Route A' } })
})

it('reconciles original study IDs, discards unreadable and duplicate priorities, and restores only valid matching plans', async () => {
  const { calls, plan, checkpoint } = fixture(i => i === 1 ? { ...assignment, checks: '' } :
    { ...assignment, priorities: [7, 8, 7, '11', 99, 11], reports: [] })
  const expected = { ...assignment, reports }
  expect(await plan()).toEqual(expected)
  const request = JSON.parse(calls[0].prompt)
  expect(request).toMatchObject({ ...question, supervisor: 'reconcile', reports, brief })
  expect(request.studies.map((s: { id: number }) => s.id)).toEqual([7, 11])
  expect(request.studies[0].excerpt).toBe(quote)
  expect(await plan()).toEqual(expected)
  expect(checkpoint.save).toHaveBeenCalledTimes(1)
  expect(calls).toHaveLength(2)
  checkpoint.state.direction!.assignment.checks = ''
  expect(await plan()).toEqual(expected)
  expect(await plan([])).toEqual({ ...assignment, reports: [] })
  expect(calls).toHaveLength(4)
})

it('checks cancellation before returning saved assignments and verdicts', async () => {
  const { ctl, plan, audit, ctx, calls } = fixture(i => i === 1 ? assignment : approved)
  await plan()
  await audit()
  ctx.log.checkpoint.mockImplementationOnce(async () => ctl.abort())
  await expect(plan()).rejects.toBeInstanceOf(CancelledError)
  await expect(audit()).rejects.toBeInstanceOf(CancelledError)
  expect(calls).toHaveLength(2)
})

it('accepts a veto without letting the model rewrite, reorder or change citations, and drops empty sections', async () => {
  const { audit, calls, ctx } = fixture(() => ({ keep: [4, 2, 1], omit: [3], text: 'Replace all claims', sources: [11] }))
  const result = await audit()
  expect(result).toEqual({ sections: [chapters[0], chapters[2]], omitted: 1 })
  expect(result.sections[0].paragraphs[0]).toBe(chapters[0].paragraphs[0])
  expect(ctx.log.warn).toHaveBeenCalledWith(expect.stringContaining('omitted 1'))
  const input = JSON.parse(calls[0].prompt)
  expect(input.supervisor).toBe('signoff')
  expect(input.claims[0]).toEqual({ id: 1, heading: 'Methods', claim: chapters[0].paragraphs[0].text, support: chapters[0].paragraphs[0].support })
  expect(input.bibliography[0]).toEqual({ id: 7, title: 'Route A', access: 'Full text' })
})

it.each([
  { issue: 'missing ID', bad: { keep: [1, 2], omit: [3] } },
  { issue: 'repeated ID', bad: { keep: [1, 1, 2], omit: [3] } },
  { issue: 'overlap', bad: { keep: [1, 2], omit: [2, 4] } },
  { issue: 'study ID in place of a claim ID', bad: { keep: [1, 2, 3], omit: [7] } },
  { issue: 'string ID', bad: { keep: [1, 2, 3], omit: ['4'] } },
  { issue: 'missing omit array', bad: { keep: [1, 2, 3, 4] } },
  { issue: 'null verdict', bad: null }
])('repairs a partition with $issue before saving a decision', async ({ bad }) => {
  const { audit, calls, checkpoint } = fixture(i => i === 1 ? bad : approved)
  expect(await audit()).toEqual({ sections: chapters, omitted: 0 })
  expect(calls).toHaveLength(2)
  expect(calls[1].system).toContain('Repair')
  expect(calls[1].prompt).toBe(calls[0].prompt)
  expect(Object.values(checkpoint.state.decisions!)).toEqual([approved])
  expect(checkpoint.save).toHaveBeenCalledTimes(1)
})

it('fails closed after a malformed repair and leaves no decisions to reuse', async () => {
  const { audit, calls, checkpoint } = fixture(() => ({ keep: [1], omit: [] }))
  await expect(audit()).rejects.toThrow(/resume/i)
  expect(calls).toHaveLength(2)
  expect(checkpoint.state.decisions).toEqual({})
  expect(checkpoint.save).not.toHaveBeenCalled()
})

it.each([
  { keep: [], omit: [1, 2, 3, 4] },
  { keep: [1, 2], omit: [3, 4] }
])('allows a fresh audit on resume after insufficient coverage with keep=$keep', async verdict => {
  const { audit, calls, checkpoint } = fixture(i => i === 1 ? verdict : approved)
  await expect(audit()).rejects.toThrow(/too little support/)
  expect(checkpoint.state.decisions).toEqual({})
  expect(checkpoint.save).toHaveBeenCalled()
  expect(await audit()).toEqual({ sections: chapters, omitted: 0 })
  expect(calls).toHaveLength(2)
})

it('permits a single-section review but rejects an empty one before requesting a decision', async () => {
  const { audit, calls } = fixture(() => ({ keep: [1], omit: [2] }))
  await expect(audit([])).rejects.toThrow(/no supported paragraphs/)
  expect((await audit([chapters[0]])).omitted).toBe(1)
  expect(calls).toHaveLength(1)
})

it('discards the response if the user cancels during sign-off', async () => {
  const { audit, ctl, calls, checkpoint } = fixture(() => { ctl.abort(); return approved })
  await expect(audit()).rejects.toBeInstanceOf(CancelledError)
  expect(calls).toHaveLength(1)
  expect(checkpoint.save).not.toHaveBeenCalled()
})

it('rechecks an invalid saved partition and changes to claims or their quoted support', async () => {
  const { audit, checkpoint, calls } = fixture(() => approved)
  await audit()
  await audit(structuredClone(chapters))
  expect(calls).toHaveLength(1)
  const decisions = checkpoint.state.decisions!
  decisions[Object.keys(decisions)[0]] = { keep: [1, 2, 2], omit: [4] }
  await audit()
  expect(calls).toHaveLength(2)
  const changed = structuredClone(chapters)
  changed[0].paragraphs[0].text = 'The study observed 50 riders.'
  await audit(changed)
  expect(calls).toHaveLength(3)
  changed[0].paragraphs[0].support[0].quote = 'We observed 50 riders.'
  await audit(changed)
  expect(calls).toHaveLength(4)
})

it('resumes a long review at the interrupted batch and rechecks only the batch containing an edit', async () => {
  const input = [{ heading: 'Long review', paragraphs: Array.from({ length: 80 }, (_, i) => paragraph(i + ' ' + 'x'.repeat(720))) }]
  const { audit, calls, checkpoint } = fixture((i, req) => {
    if (i === 2) throw new ProviderLimitError('Quota reached')
    const ids = JSON.parse(req.prompt).claims.map((row: { id: number }) => row.id)
    return { keep: ids, omit: [] }
  })
  await expect(audit(input)).rejects.toBeInstanceOf(ProviderLimitError)
  expect(calls).toHaveLength(2)
  expect(Object.keys(checkpoint.state.decisions!)).toHaveLength(1)
  expect((await audit(input)).sections).toEqual(input)
  expect(calls[2].prompt).toBe(calls[1].prompt)
  const ids = calls.slice(1).flatMap(req => JSON.parse(req.prompt).claims.map((row: { id: number }) => row.id))
  expect(ids[0]).toBeGreaterThan(1)
  const n = calls.length
  input[0].paragraphs[79].text = 'Updated final claim.'
  await audit(input)
  expect(calls).toHaveLength(n + 1)
  expect(JSON.parse(calls[n].prompt).claims.at(-1)).toMatchObject({ id: 80, claim: 'Updated final claim.' })
})
