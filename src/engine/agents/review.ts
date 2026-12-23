import type { WritingSkill } from '../skills'
import { readContext } from '../context'
import { reviewPaths, reviewPdfs } from '../review-pdfs'
import { checkSources, saveEvidence, type EvidenceContext } from '../evidence'
import { join } from 'path'
import { promises as fs } from 'node:fs'
import { renderDocument } from '../export-documents'
import { orderCitations } from './review-grounding'
import { synthesizeReview } from './review-synthesis'
import { ReviewCheckpoint } from './review-checkpoint'
import { collectPapers } from './review-collection'
import type { ReviewOptions, ReviewAgentId, ReviewAgentStatus } from '../../shared/ipc'
import { throwIfCancelled } from '../types'
import { planReviewQueries } from './review-search'
import { reviewBrief } from './review-supervisor'
import { discover, type SearchContext } from './discovery'
import { buildBibtex, generateCitationKey, uniqueKeys } from '../scholar'
import { writeJSON, writeText } from '../util'
import { renderReview } from './review-report'

export function validateReview(input: ReviewOptions): ReviewOptions {
  if(input.thesisSections !== undefined && ![3,5,7].includes(input.thesisSections)) throw new Error('Choose a valid thesis chapter depth.')
  if (input.reviewFormat !== undefined && !['review', 'paper', 'thesis'].includes(input.reviewFormat))
    throw new Error('Choose a review format.')
  if (typeof input.topic !== 'string' || !input.topic.trim())
    throw new Error('Enter your review prompt.')
  if (input.focus != null && (typeof input.focus !== 'string' || input.focus.length > 3000)) throw new Error('Use up to 3,000 characters of context.')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.researchCutoff)) throw new Error('Choose a valid cutoff month.')
  const { fromYear, maxSources, researchCutoff } = input
  if (fromYear !== undefined && (!Number.isInteger(fromYear) || fromYear < 1000 || fromYear > Number(researchCutoff.slice(0, 4))))
    throw new Error('Start year must be a four-digit year on or before the cutoff.')
  if (![10, 20, 40].includes(maxSources)) throw new Error('Choose a review size of 10, 20 or 40 sources.')
  const sources = { ...checkSources(input, true), ...reviewPaths(input) }
  if (input.contextDir != null && typeof input.contextDir !== 'string') throw new Error('Choose a context folder.')
  if (input.fullTextOnly && !sources.downloadPdfs) throw new Error('Turn on full-text downloads or clear the full-text requirement.')
  return { ...sources, deep: input.deep === true, thorough: input.thorough === true || input.deep === true,
    fullTextOnly: input.fullTextOnly === true, topic: input.topic.trim(), focus: input.focus?.trim() ?? '',
    contextDir: input.contextDir?.trim(), researchCutoff, fromYear, maxSources, reviewFormat: input.reviewFormat,
    ...(input.reviewFormat==='thesis' && input.thesisSections ? {thesisSections:input.thesisSections} : {}) }
}

interface ReviewContext extends SearchContext {
  resume?: boolean
  checkpointDir?: string
  continueWithCollected?: AbortSignal
  skills?: WritingSkill[]
  download?: EvidenceContext['download']
}

type Team = Partial<Record<ReviewAgentId, ReviewAgentStatus>>
type Milestone = ReviewAgentStatus & { agent: ReviewAgentId; at: string }

export async function runReview(input: ReviewOptions, ctx: ReviewContext): Promise<string> {
  const team: Team = {}
  const events: Milestone[] = []
  const log: ReviewContext['log'] = {
    ...ctx.log,
    agent(agent, status, detail) {
      team[agent] = { status, detail }
      events.push({ at: new Date().toISOString(), agent, status, detail })
      ctx.log.agent?.(agent, status, detail)
    }
  }
  try {
    return await executeReview(input, { ...ctx, log }, team, events)
  } catch (error) {
    for (const agent of Object.keys(team) as ReviewAgentId[]) {
      if (team[agent]?.status === 'running') log.agent?.(agent, 'failed', ctx.signal.aborted ? 'Stopped' : 'Review interrupted')
    }
    throw error
  }
}

async function executeReview(input: ReviewOptions, ctx: ReviewContext, team: Team, events: Milestone[]): Promise<string> {
  const options = validateReview(input)
  const { log, signal, runDir } = ctx
  const { topic, focus, maxSources } = options
  throwIfCancelled(signal)
  const checkpoint = new ReviewCheckpoint(runDir, options, ctx.checkpointDir)
  if (ctx.resume) await checkpoint.load(options, log)
  const { state } = checkpoint
  const reader: EvidenceContext = { ...ctx, question: [topic, focus].filter(Boolean).join(' '), stage: 'retrieval' }
  if (!state.plan) {
    throwIfCancelled(signal)
    log.stage('setup', 'running', 'Preparing review sources')
    const context = options.contextDir ? await readContext(options.contextDir, ctx) : undefined
    const local = await reviewPdfs(options, reader)
    // Save attachments before the first provider call. Retrying scope or query
    // planning must reuse the copies already placed in this run's papers folder.
    await checkpoint.plan({ planning: true, queries: [], local: local.map(d => d.paper), context }, local, !!ctx.checkpointDir)
  } else log.info('Restored the review plan and attached papers.')
  const plan = state.plan!
  const { context, local } = plan
  const web = local.length < maxSources && !options.localOnly
  const preserve = !!ctx.checkpointDir || !!local.length
  if (!plan.brief) {
    // Older checkpoints already have their search terms and selected sources.
    plan.brief = await reviewBrief(options, context, web, ctx)
    if (preserve) await checkpoint.save()
  }
  log.agent?.('supervisor', 'done', 'Research brief ready')
  if (plan.planning) {
    if (web) log.agent?.('search', 'running', 'Planning three independent searches')
    plan.queries = web ? await planReviewQueries(options, context, plan.brief, ctx) : []
    throwIfCancelled(signal)
    if (!plan.queries.length && !local.length) throw new Error('The researcher did not provide usable search terms. Retry the review.')
    plan.searchFallback = team.search?.status === 'fallback' ? team.search.detail : undefined
    plan.planning = false
    if (preserve) await checkpoint.save()
  }
  const { queries, searchFallback } = plan
  if (queries.length) log.agent?.('search', 'running', 'Checking studies against the scope')
  else if (!searchFallback) log.agent?.('search', 'skipped', 'Using local papers only')
  log.stage('setup', 'done', `${queries.length} ${queries.length === 1 ? 'search' : 'searches'} planned`)

  if (!state.selection) {
    const metrics = { searches: 0, screened: 0, excluded: 0 }
    const searchLog: typeof log = {
      info: message => log.info(message), warn: message => log.warn(message), error: message => log.error(message),
      stage: (...args) => log.stage(...args), checkpoint: log.checkpoint?.bind(log),
      count: (name, n = 1) => {
        if (name === 'searches' || name === 'screened' || name === 'excluded') metrics[name] += n
        log.count?.(name, n)
      }
    }
    const { picked, searches } = await discover(options, queries, local, context, { ...ctx, log: searchLog })
    state.selection = { picked, searches: searches.map(({ query, found, eligible, failed }) => ({ query, found, eligible, failed })), metrics }
    state.queued = Math.min(maxSources, local.length + picked.length)
    await checkpoint.save()
  } else {
    const { metrics } = state.selection
    log.count?.('searches', metrics.searches)
    log.count?.('screened', metrics.screened)
    log.count?.('excluded', metrics.excluded)
    log.stage('literature', 'done', metrics.screened + ' screened · restored selection')
  }
  const { searches } = state.selection
  if (searchFallback) log.agent?.('search', 'fallback', searchFallback)
  else if (queries.length) log.agent?.('search', 'done', searches.length + ' searches · ' + state.selection.metrics.screened + ' screened')
  log.agent?.('readers', 'running', 'Collecting and reading sources')
  const studies = await collectPapers(options, reader, checkpoint, ctx.continueWithCollected)
  await log.checkpoint?.()
  throwIfCancelled(signal)
  const abstracts = studies.filter(s => s.evidence.label === 'Abstract only').length
  log.agent?.('readers', 'done', studies.length + ' usable · ' + abstracts + ' abstract only')
  const keys = uniqueKeys(studies.map(({ paper: p }, i) => p.source === 'local' ? 'AttachedPDF' + (i + 1) :
    generateCitationKey(p.authors, p.year ?? Number(p.publicationDate?.slice(0, 4)), p.title)))
  const sources = studies.map(({ paper, evidence }, i) => ({ id: i + 1, key: keys[i], paper, evidence }))
  async function saveSources(list: typeof sources, cited = list.length) {
    await writeJSON(join(runDir, 'sources.json'), list)
    await saveEvidence(runDir, list, list.map(s => s.key))
    await writeText(join(runDir, 'references.bib'), list.slice(0, cited).map(s => buildBibtex(s.paper, s.key)).join('\n\n') + '\n')
  }
  // Preserve the collected sources even if the writing provider disconnects.
  await saveSources(sources)
  const draft = await synthesizeReview(options, studies, reader, checkpoint, context, ctx.skills)
  await log.checkpoint?.()
  throwIfCancelled(signal)
  const final = orderCitations(draft.sections, sources)
  log.agent?.('verification', 'done', final.count + ' cited sources matched to bibliography')
  log.stage('verification', 'done', 'Checked claims, quotations and reference order')
  log.stage('finalize', 'running', 'Formatting review and references')
  await saveSources(final.sources, final.count)
  await writeJSON(join(runDir, 'claims.json'), final.sections)
  const report = renderReview({ ...options, reviewFormat: draft.format }, final.sections, final.sources, searches, draft.rejected)
  await writeText(join(runDir, 'review.md'), report.markdown)
  await fs.writeFile(join(runDir, 'review.docx'), renderDocument(report.document, 'docx'))
  if (draft.format !== 'review') await writeText(join(runDir, 'review.tex'), report.latex)
  throwIfCancelled(signal)
  const output = join(runDir, 'review.html')
  await writeText(output, report.html)
  throwIfCancelled(signal)
  await writeJSON(join(runDir, 'review-team.json'), {
    format: draft.format, team, events,
    results: { collected: studies.length, abstracts, cited: final.count, sections: final.sections.length,
      paragraphs: final.sections.reduce((n, s) => n + s.paragraphs.length, 0), omitted: draft.rejected }
  })
  throwIfCancelled(signal)
  await checkpoint.clear().catch(() => log.warn('Could not remove all temporary review files.'))
  log.stage('finalize', 'done', 'Report and references saved')
  return output
}
