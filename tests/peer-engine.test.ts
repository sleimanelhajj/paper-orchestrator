import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import { draftText, keywords, readDraft, suggestedQueries } from '../src/engine/manuscript'
import { checkedFindings, reviewManuscript, shortlist, validatePeer } from '../src/engine/peer-review'
import type { ScholarPaper } from '../src/engine/scholar'
import type { LLMRequest } from '../src/engine/types'
import type { PeerRequest, PeerStatus, PriorPaper, Reviewer } from '../src/shared/peer'
import type { Article } from '../src/shared/research'

const quote = 'The [A+B] timetable\nuses two stations.'
const manuscript = 'Confidential sample. ' + quote + ' We compared traveler waiting times under three schedules.'
const request: PeerRequest = {
  projectId: 'synthetic', draft: { name: 'draft.md', terms: ['private suggestion'], truncated: false,
    pages: [{ number: 4, label: 'Page 4', text: manuscript }] },
  focus: 'Private focus', queries: [], reviewers: { novelty: 'chatgpt', methods: 'claude', claims: 'chatgpt' }
}
const finding = { severity: 'major', quote: quote.replace('\n', ' '), issue: 'Sampling may be narrow.', action: 'Compare more locations.', page: 4 }
const comparison = { paper: 1, excerpt: 2, verdict: 'partial', quote: 'Three stations were included.', overlap: 'Timetables', difference: 'Sample' }
const prior: PriorPaper = {
  title: 'Scheduling', year: 2022, origin: 'Project library', passages: [
    { location: 'Page 1', text: 'The protocol screened multiple locations.' },
    { location: 'Page 9', text: 'Three stations  were included.' }
  ]
}
const local: Article = {
  id: 'l', title: 'Station timetables', authors: [], year: 2021, venue: 'Rail', abstract: 'A local comparison of timetables.',
  access: 'Full text', origin: 'local', projects: ['synthetic'], file: 'local.pdf', starred: false, addedAt: 1, runs: []
}
const remote: ScholarPaper = {
  title: 'Travel times', authors: [], year: 2022, venue: 'Rail', abstract: 'Waiting times by station.',
  source: 's2', doi: '10.1000/rail', citationCount: 3, openAccess: true
}

type Dependencies = Parameters<typeof reviewManuscript>[1]

/** No live account, project folder or search service. Each reviewer gets a fresh fake client. */
function rig(reply: (id: Reviewer) => unknown = id => ({ findings: [{ ...finding, issue: 'private opinion ' + id }] })) {
  const controller = new AbortController()
  const calls: { reviewer: Reviewer; provider: string; req: LLMRequest }[] = []
  const activeAtReply: number[] = []
  const updates: PeerStatus[] = []
  const search = vi.fn<NonNullable<Dependencies['search']>>(async id => ({ id, name: id, papers: [] }))
  const online = vi.fn<Dependencies['online']>(async () => [])
  const pages = vi.fn<Dependencies['pages']>(async articleId => [{ articleId, location: 'Page 3', text: 'Project timetable data.' }])
  const deps: Dependencies = {
    signal: controller.signal, articles: [local], pages, online, search,
    progress: event => updates.push(event),
    client: async (provider, reviewer, work) => {
      const raw = await work({
        complete: async () => { throw new Error('Expected a structured review') },
        completeJSON: async <T>(req: LLMRequest): Promise<T> => {
          calls.push({ reviewer, provider, req })
          await Promise.resolve()
          activeAtReply.push(calls.length)
          return reply(reviewer) as T
        }
      })
      return { raw, model: 'synthetic ' + reviewer }
    }
  }
  return { deps, calls, updates, search, online, pages, activeAtReply, controller }
}

describe('manuscript intake', () => {
  it('keeps suggestions short and local, excluding references, URLs, email addresses and markup commands', () => {
    const text = 'Railway scheduling timetable. railway scheduling. contact@hidden.example https://example.org/hidden \\secretcmd\nReferences\nOfftopic reminder.'
    const suggestions = suggestedQueries(text)
    expect(suggestions.length).toBeGreaterThan(0)
    expect(suggestions.length).toBeLessThanOrEqual(3)
    expect(suggestions.join(' ')).toContain('railway')
    expect(suggestions.join(' ')).not.toMatch(/hidden|example|secretcmd|offtopic|reminder/i)
    expect(suggestions.every(s => s.length <= 120 && s.split(' ').length <= 12)).toBe(true)
    expect(keywords('Trains tracks trains')).toEqual(['trains', 'tracks'])
    expect(suggestedQueries('This study proposes')).toEqual([])
  })

  it('bounds pasted manuscripts and rejects invalid page numbers, lengths and public queries before any requests', async () => {
    const draft = draftText('Pasted draft', manuscript.repeat(1800))
    expect(draft.truncated).toBe(true)
    expect(draft.pages.length).toBeGreaterThan(1)
    expect(draft.pages.every((p, i) => p.number === i + 1 && p.text.length <= 4000)).toBe(true)
    expect(() => validatePeer({ ...request, draft })).not.toThrow()
    expect(() => validatePeer({ ...request, draft: draftText('Short', 'One sentence') })).toThrow()
    expect(() => validatePeer({ ...request, draft: { ...draft, pages: [draft.pages[0], draft.pages[0]] } })).toThrow()
    expect(() => validatePeer({ ...request, focus: 'x'.repeat(5001) })).toThrow()
    const run = rig()
    for (const queries of [['x'.repeat(121)], ['a '.repeat(13)], ['a','b','c','d'], ['https://example.org'], ['draft.docx'], ['a@example.org']]) {
      await expect(reviewManuscript({ ...request, queries }, run.deps)).rejects.toThrow()
    }
    expect(run.search).not.toHaveBeenCalled()
    expect(run.calls).toHaveLength(0)
  })

  it('reads Word body paragraphs and ignores deleted revisions, moved-away runs and unrelated archive entries', async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), 'po-peer-docx-'))
    try {
      const path = join(dir, 'synthetic.docx')
      const body = '<w:document xmlns:w="urn:word"><w:body><w:p><w:r><w:t>Trains &amp; buses</w:t></w:r></w:p>' +
        '<w:p><w:del><w:r><w:t>removed</w:t></w:r></w:del><w:moveFrom><w:r><w:t>hidden</w:t></w:r></w:moveFrom>' +
        '<w:r><w:t>' + manuscript + '</w:t></w:r></w:p></w:body></w:document>'
      await fs.writeFile(path, zipSync({ 'word/document.xml': strToU8(body), 'word/comments.xml': strToU8('private comments') }))
      const draft = await readDraft(path, new AbortController().signal)
      expect(draft.name).toBe('synthetic.docx')
      expect(draft.pages[0].text).toBe('Trains & buses\n' + manuscript)
      await fs.writeFile(path, zipSync({ 'missing.xml': strToU8(body) }))
      await expect(readDraft(path, new AbortController().signal)).rejects.toThrow(/DOCX/)
    } finally { await fs.rm(dir, { recursive: true, force: true }) }
  })
})

describe('review evidence', () => {
  it('keeps original draft and source whitespace and derives the location from the actual excerpt', () => {
    const checked = checkedFindings({ findings: [{ ...finding, comparison: { ...comparison, location: 'Page 999' } }] }, request, [prior])
    expect(checked.discarded).toBe(0)
    expect(checked.findings[0]).toMatchObject({ page: 4, quote, comparison: {
      verdict: 'partial', location: 'Page 9', quote: prior.passages[1].text, paper: 1
    } })
  })

  it('rejects invented, short, misattributed or ungrounded matches without discarding a valid internal finding', () => {
    const invalid = [
      { ...finding, quote: 'We never made this assertion.' }, { ...finding, quote: 'two' }, { ...finding, page: 1 },
      { ...finding, issue: 'This was already published.' }, { ...finding, issue: 'This is not novel.' },
      ...[{ paper: 2 }, { excerpt: 1 }, { excerpt: 0 }, { quote: 'All sites were included.' }, { verdict: 'certain' }, { difference: '' }]
        .map(patch => ({ ...finding, comparison: { ...comparison, ...patch } }))
    ]
    expect(checkedFindings({ findings: [finding, ...invalid] }, request, [prior])).toEqual({
      discarded: invalid.length, findings: [{ ...finding, quote }]
    })
  })

  it('deduplicates matching DOIs without merging different DOIs that have identical titles', () => {
    const items = shortlist([{ ...local, doi: '10.1000/RAIL' }], [remote, { ...remote, doi: '10.1000/other' }], 'trains')
    expect(items).toHaveLength(2)
    expect(items.find(i => i.lib)?.web).toEqual(remote)
  })
})

describe('independent AI panel', () => {
  it('starts all three calls before any response, shares only evidence and gives each its own role and provider', async () => {
    const run = rig()
    const result = await reviewManuscript(request, run.deps)
    expect(run.activeAtReply).toEqual([3, 3, 3])
    expect(run.search).not.toHaveBeenCalled()
    expect(run.online).not.toHaveBeenCalled()
    expect(run.pages).toHaveBeenCalledWith(local.id)
    expect(result.prior[0].articleId).toBe(local.id)
    expect(new Set(run.calls.map(c => c.req.system)).size).toBe(3)
    expect(new Set(run.calls.map(c => c.req.prompt)).size).toBe(1)
    for (const { reviewer, provider, req } of run.calls) {
      expect(provider).toBe(request.reviewers[reviewer])
      expect(JSON.parse(req.prompt).manuscript[0]).toEqual({ page: 4, text: manuscript })
      expect(req.prompt).toContain('Project timetable data.')
      expect(req.prompt).not.toMatch(/private opinion|private suggestion|local\.pdf/)
      expect(req.system).not.toContain('private opinion')
      expect(result.opinions.find(o => o.reviewer === reviewer)?.findings[0].issue).toBe('private opinion ' + reviewer)
    }
    expect(run.updates.filter(s => s.phase === 'panel').map(s => s.completed.length)).toEqual([0, 1, 2, 3])
  })

  it('sends only explicitly selected public terms and retains results and failed searches when full text is unavailable', async () => {
    const run = rig()
    const queries = ['station planning', 'railway scheduling']
    run.search.mockImplementation(async (id, term) => {
      if (id === 's2') throw new Error('offline')
      return { id, name: id, papers: id === 'openalex' ? [remote] : [], error: id === 'crossref' ? 'Service unavailable' : undefined }
    })
    run.online.mockRejectedValue(new Error('PDF offline'))
    const report = await reviewManuscript({ ...request, queries }, run.deps)
    expect(new Set(run.search.mock.calls.map(args => args[1]))).toEqual(new Set(queries))
    expect(JSON.stringify(run.search.mock.calls)).not.toMatch(/Confidential|Private focus|private suggestion/)
    expect(report.search.some(s => s.index === 's2' && s.error)).toBe(true)
    expect(report.search.some(s => s.error === 'Service unavailable')).toBe(true)
    expect(report.screened).toBe(2)
    expect(report.prior.find(p => p.doi === remote.doi)?.passages).toEqual([{ location: 'Abstract', text: remote.abstract }])
  })

  it('keeps one successful review, clearly reports failures and rejects total panel failure', async () => {
    const run = rig(id => {
      if (id === 'claims') throw new Error('Reviewer offline')
      return { findings: [id === 'novelty' ? finding : { ...finding, quote: 'invented words' }] }
    })
    const report = await reviewManuscript(request, run.deps)
    expect(report.opinions.find(o => o.reviewer === 'novelty')?.findings).toHaveLength(1)
    expect(report.opinions.find(o => o.reviewer === 'claims')?.error).toContain('Reviewer offline')
    expect(report.opinions.find(o => o.reviewer === 'methods')).toMatchObject({ discarded: 1, error: expect.any(String) })
    await expect(reviewManuscript(request, rig(() => ({ findings: [] })).deps)).rejects.toThrow(/No reviewer/)
  })

  it('does not return a report or mark reviewers complete after cancellation', async () => {
    const run = rig(() => { run.controller.abort(); return { findings: [finding] } })
    await expect(reviewManuscript(request, run.deps)).rejects.toMatchObject({ name: 'AbortError' })
    expect(run.updates.at(-1)?.completed).toEqual([])
  })
})
