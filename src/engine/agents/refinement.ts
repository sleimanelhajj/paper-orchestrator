/**
 * Content refinement agent. Port of PaperOrchestra methods/agents/content_refinement_agent.py
 * (Copyright 2026 Google LLC, Apache-2.0) and autoraters/agent_review.py.
 *
 * Loop (as upstream): compile the draft, get a peer review + score (ensemble of reviewers merged by a
 * meta-reviewer), then up to maxReflections rounds of revise -> compile -> re-review. A round is accepted when
 * the Overall score rises, or stays equal with sub-axis gains >= drops; otherwise it is reverted and the loop
 * stops. Then one formatting pass (page limit / figure & table layout) and the final PDF is written.
 *
 * Differences from upstream: the model sees LaTeX source + compile info + page count instead of the PDF /
 * page images (no Gemini); compile errors get up to MAX_FIX_ATTEMPTS writer repair attempts.
 */
import { promises as fs } from 'fs'
import path from 'path'
import type { RunContext } from '../types'
import { CancelledError, throwIfCancelled } from '../types'
import { compileLatex, countPdfPages, pageCountFromLog, type CompileResult } from '../latex/compile'
import { mapLimit, readTextIfExists, stripCodeFence, writeJSON, writeText } from '../util'
import {
  agentReviewPrompt,
  agentReviewSystemPrompt,
  contentRefinementSystemPrompt,
  fixCompileErrorsPrompt,
  metaReviewPrompt,
  metaReviewerSystemPrompt,
  refinementUserPrompt
} from '../prompts/refinement'
import { withSkills } from '../skills'
import { formattingFixPrompt, formattingReviewPrompt } from '../prompts/format'

export interface RefinementDeps {
  /** Injectable for tests. Defaults to the real LaTeX compiler. */
  compile?: (texPath: string) => Promise<CompileResult>
}

type Review = Record<string, unknown>

const MAX_FIX_ATTEMPTS = 2
const REVIEW_ENSEMBLE = 3
const MAX_FORMATTING_LOOPS = 1
const SCORE_AXES = ['Originality', 'Quality', 'Clarity', 'Significance', 'Soundness', 'Presentation', 'Contribution', 'Overall', 'Confidence']
const SCORE_LIMITS: Record<string, [number, number]> = {
  Originality: [1, 4],
  Quality: [1, 4],
  Clarity: [1, 4],
  Significance: [1, 4],
  Soundness: [1, 4],
  Presentation: [1, 4],
  Contribution: [1, 4],
  Overall: [1, 10],
  Confidence: [1, 5]
}

export function extractScores(review: Review): Record<string, number> {
  const out: Record<string, number> = {}
  for (const axis of SCORE_AXES) {
    const n = parseFloat(String(review[axis] ?? 0))
    out[axis] = Number.isFinite(n) ? n : 0
  }
  return out
}

/** Parses the worklog JSON block and the LaTeX block of a refinement answer. */
export function parseWorklogAndLatex(text: string): { worklog: unknown; latex: string } {
  const latexMatch = text.match(/```latex\s*\n([\s\S]*?)```/i)
  let latex = latexMatch ? latexMatch[1].trim() : ''
  if (!latex) {
    // Unterminated block: take everything after ```latex
    const open = text.match(/```latex\s*\n([\s\S]*)$/i)
    if (open) latex = open[1].replace(/```\s*$/, '').trim()
  }
  let worklog: unknown = {}
  const jsonMatch = text.match(/```json\s*\n([\s\S]*?)```/i)
  if (jsonMatch) {
    try {
      worklog = JSON.parse(jsonMatch[1])
    } catch {
      worklog = { raw: jsonMatch[1].trim() }
    }
  }
  return { worklog, latex }
}

function hasFormattingIssues(review: Review): boolean {
  const none = (v: unknown): boolean => typeof v !== 'string' || !v || v.toLowerCase().trim() === 'none'
  const figs = review['figure_and_tables']
  if (figs && typeof figs === 'object' && !Array.isArray(figs)) {
    for (const d of Object.values(figs as Record<string, unknown>)) {
      if (d && typeof d === 'object' && !none((d as Record<string, unknown>)['detected_issue'])) return true
    }
  }
  const other = review['other_issues']
  if (Array.isArray(other)) {
    for (const item of other) {
      if (item && typeof item === 'object') {
        if (!none((item as Record<string, unknown>)['detected_issue'])) return true
      } else if (typeof item === 'string' && item.toLowerCase() !== 'none') return true
    }
  } else if (typeof other === 'string' && other.toLowerCase() !== 'none') return true
  return false
}

export async function runRefinementAgent(ctx: RunContext, deps: RefinementDeps = {}): Promise<string> {
  const { llm, log, signal, paths, settings } = ctx
  const dir = paths.refinementDir
  await fs.mkdir(path.join(dir, 'peer_reviews'), { recursive: true })
  const compile = deps.compile ?? ((texPath: string) => compileLatex(texPath, settings.toolchain, { signal, timeoutMs: 600_000 }))

  const guidelines = (await readTextIfExists(paths.guidelinesFile)) ?? ''
  const experimentalLog = (await readTextIfExists(paths.experimentalLogFile)) ?? ''
  const citations = (await readTextIfExists(paths.citationMapFile)) ?? ''
  const draft = await readTextIfExists(path.join(dir, 'raw_draft_paper.tex'))
  if (draft === null) throw new Error(`Refinement: missing raw_draft_paper.tex in ${dir}`)

  const skills = settings.skills ?? []
  if (skills.length) log.info(`Applying skills: ${skills.map((s) => s.name).join(', ')}`)
  const refineSystem = withSkills(contentRefinementSystemPrompt, skills)

  const worklogs: Record<string, unknown> = {}
  const formatWorklogs: Record<string, unknown> = {}

  // ---- compile helpers --------------------------------------------------------------
  const compileInfo = async (res: CompileResult): Promise<string> => {
    const pages = (await countPdfPages(res.pdfPath)) ?? pageCountFromLog(res.log)
    const warn = res.errors.filter((e) => /undefined/i.test(e))
    return (
      `Compiled successfully. Page count: ${pages ?? 'unknown'} (whole PDF including references/appendix).` +
      (warn.length ? `\nCompile warnings:\n${warn.slice(0, 15).join('\n')}` : '')
    )
  }

  /** Writes name.tex, compiles; on failure asks the writer to repair it (up to MAX_FIX_ATTEMPTS). */
  const compileWithFix = async (name: string, tex: string): Promise<{ ok: boolean; tex: string; res: CompileResult }> => {
    let cur = tex
    let res: CompileResult | undefined
    for (let attempt = 0; attempt <= MAX_FIX_ATTEMPTS; attempt++) {
      throwIfCancelled(signal)
      await writeText(path.join(dir, `${name}.tex`), cur)
      res = await compile(path.join(dir, `${name}.tex`))
      if (res.ok) return { ok: true, tex: cur, res }
      if (attempt === MAX_FIX_ATTEMPTS) break
      log.warn(`${name}: compile failed (${res.errors[0] ?? 'unknown error'}); fix attempt ${attempt + 1}/${MAX_FIX_ATTEMPTS}`)
      const answer = await llm.complete({
        role: 'writer',
        prompt: fixCompileErrorsPrompt(cur, res.errors, res.log.slice(-3000)),
        label: `fix LaTeX errors (${name})`
      })
      const fixed = stripCodeFence(answer, 'latex')
      if (!fixed || fixed === cur) break
      cur = fixed
    }
    return { ok: false, tex: cur, res: res! }
  }

  // ---- reviewer (autoraters/agent_review.py) -----------------------------------------
  const peerReview = async (tex: string, info: string, label: string): Promise<{ review: Review; score: number }> => {
    const paperText = `${tex}\n\n[COMPILE INFO]\n${info}`
    const reviews = (
      await mapLimit(Array.from({ length: REVIEW_ENSEMBLE }, (_, i) => i), settings.concurrency, async (i) => {
        try {
          return await llm.completeJSON<Review>({
            role: 'critic',
            system: agentReviewSystemPrompt(),
            prompt: agentReviewPrompt(paperText),
            label: `review ${label} (${i + 1}/${REVIEW_ENSEMBLE})`
          })
        } catch (e) {
          if (e instanceof CancelledError || signal.aborted) throw e
          log.warn(`review ${label} #${i + 1} failed: ${(e as Error).message}`)
          return null
        }
      })
    ).filter((r): r is Review => !!r && typeof r === 'object')
    if (reviews.length === 0) throw new Error(`All reviewer calls failed for ${label}`)
    throwIfCancelled(signal)

    let review: Review = reviews[0]
    if (reviews.length > 1) {
      try {
        review = await llm.completeJSON<Review>({
          role: 'critic',
          system: metaReviewerSystemPrompt(reviews.length),
          prompt: metaReviewPrompt(reviews),
          label: `meta-review ${label}`
        })
      } catch (e) {
        if (e instanceof CancelledError || signal.aborted) throw e
        log.warn(`meta-review failed, using first review: ${(e as Error).message}`)
        review = reviews[0]
      }
    }
    // Average the integer scores over the ensemble (as upstream).
    for (const [axis, [lo, hi]] of Object.entries(SCORE_LIMITS)) {
      const vals: number[] = []
      for (const r of reviews) {
        if (axis in r) {
          const n = parseInt(String(r[axis]), 10)
          if (Number.isFinite(n) && n >= lo && n <= hi) vals.push(n)
        }
      }
      if (vals.length) review[axis] = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
    }
    const score = extractScores(review)['Overall']
    await writeJSON(path.join(dir, 'peer_reviews', `review_${label === 'initial' ? 'v0' : label}.json`), review)
    return { review, score }
  }

  // ---- step 0: initial compile + baseline review --------------------------------------
  log.stage('refinement', 'running', 'compiling the first draft')
  const initial = await compileWithFix('initial_draft', draft)
  if (!initial.ok) {
    throw new Error(`The first draft could not be compiled to PDF. Main LaTeX errors:\n${initial.res.errors.slice(0, 10).join('\n')}`)
  }
  let currentTex = initial.tex
  let validPdf = initial.res.pdfPath
  let validInfo = await compileInfo(initial.res)

  log.stage('refinement', 'running', 'reviewing the first draft')
  let { review: currentReview, score: currentScore } = await peerReview(currentTex, validInfo, 'initial')
  log.info(`Initial reviewer score: ${currentScore}/10`)

  // ---- content refinement loop ---------------------------------------------------------
  for (let i = 0; i < settings.maxReflections; i++) {
    throwIfCancelled(signal)
    const round = i + 1
    const name = `refined_paper_v${round}`
    log.stage('refinement', 'running', `round ${round}/${settings.maxReflections} — score ${currentScore}`)
    try {
      const answer = await llm.complete({
        role: 'writer',
        system: refineSystem,
        prompt: refinementUserPrompt({
          iteration: round,
          previousLog: Object.keys(worklogs).length ? JSON.stringify(worklogs, null, 4) : 'None',
          score: currentScore,
          reviewJson: JSON.stringify(currentReview, null, 2),
          guidelines,
          experimentalLog,
          citations,
          latex: currentTex,
          compileInfo: validInfo
        }),
        label: `refinement round ${round}`
      })
      const parsed = parseWorklogAndLatex(answer)
      if (!parsed.latex) {
        log.warn('Refinement returned no LaTeX; stopping the loop.')
        break
      }
      throwIfCancelled(signal)

      const cand = await compileWithFix(name, parsed.latex)
      if (!cand.ok) {
        log.warn(`Round ${round}: candidate does not compile (${cand.res.errors[0] ?? 'unknown'}); keeping the previous version.`)
        continue
      }
      const candInfo = await compileInfo(cand.res)
      const { review: newReview, score: newScore } = await peerReview(cand.tex, candInfo, `v${round}`)

      const oldM = extractScores(currentReview)
      const newM = extractScores(newReview)
      let gain = 0
      let drop = 0
      const deltas: Record<string, number> = {}
      for (const k of Object.keys(newM)) {
        if (k === 'Overall' || k === 'Confidence') continue
        const d = (newM[k] ?? 0) - (oldM[k] ?? 0)
        deltas[k] = d
        if (d > 0) gain += d
        else if (d < 0) drop += -d
      }
      const entry: Record<string, unknown> = {
        round,
        agent_plan: parsed.worklog,
        scores_before: oldM,
        scores_after: newM,
        deltas,
        total_gain: gain,
        total_drop: drop,
        outcome: 'UNKNOWN'
      }
      const accept = (outcome: string): void => {
        entry.outcome = outcome
        worklogs[`v${round}`] = entry
        currentTex = cand.tex
        currentScore = newScore
        currentReview = newReview
        validPdf = cand.res.pdfPath
        validInfo = candInfo
      }
      let stop = false
      if (newM['Overall'] > oldM['Overall']) {
        log.info(`Round ${round}: Overall ${oldM['Overall']} -> ${newM['Overall']}, accepted.`)
        accept('ACCEPTED_SCORE_INCREASE')
      } else if (newM['Overall'] < oldM['Overall']) {
        log.info(`Round ${round}: Overall score decreased, reverting.`)
        entry.outcome = 'REJECTED_SCORE_DECREASE'
        worklogs[`v${round}`] = entry
        stop = true
      } else if (drop > gain) {
        log.info(`Round ${round}: Overall unchanged but sub-axes degraded, reverting.`)
        entry.outcome = 'REJECTED_DEGRADATION'
        worklogs[`v${round}`] = entry
        stop = true
      } else {
        log.info(`Round ${round}: Overall unchanged, sub-axes stable or improved, accepted.`)
        accept('ACCEPTED_NEUTRAL_IMPROVEMENT')
      }
      await writeJSON(path.join(dir, 'content_refinement_worklog.json'), worklogs)
      if (stop) break
    } catch (e) {
      if (e instanceof CancelledError || signal.aborted) throw e
      log.warn(`Refinement round ${round} failed: ${(e as Error).message}`)
      break
    }
  }

  // ---- formatting loop -------------------------------------------------------------------
  await writeText(path.join(dir, 'format_candidate_v0.tex'), currentTex)
  for (let f = 0; f < MAX_FORMATTING_LOOPS; f++) {
    throwIfCancelled(signal)
    log.stage('refinement', 'running', `formatting check — score ${currentScore}`)
    try {
      const fmtReview = await llm.completeJSON<Review>({
        role: 'critic',
        prompt: formattingReviewPrompt(guidelines, currentTex, validInfo),
        label: 'formatting review'
      })
      if (!fmtReview || typeof fmtReview !== 'object' || !hasFormattingIssues(fmtReview)) {
        log.info('No critical formatting issues found.')
        break
      }
      const answer = await llm.complete({
        role: 'writer',
        prompt: formattingFixPrompt(JSON.stringify(fmtReview, null, 2), guidelines, currentTex),
        label: 'formatting fix'
      })
      const newTex = stripCodeFence(answer, 'latex')
      const name = `formatted_candidate_v${f + 1}`
      const cand = await compileWithFix(name, newTex)
      if (cand.ok) {
        currentTex = cand.tex
        validPdf = cand.res.pdfPath
        validInfo = await compileInfo(cand.res)
        formatWorklogs[`v${f + 1}`] = { outcome: 'ACCEPTED_COMPILE_SUCCESS', formatting_feedback: fmtReview }
      } else {
        formatWorklogs[`v${f + 1}`] = { outcome: 'REJECTED_COMPILE_FAILURE', formatting_feedback: fmtReview }
      }
      await writeJSON(path.join(dir, 'format_refinement_worklog.json'), formatWorklogs)
    } catch (e) {
      if (e instanceof CancelledError || signal.aborted) throw e
      log.warn(`Formatting iteration failed: ${(e as Error).message}`)
    }
  }

  // ---- final output ----------------------------------------------------------------------
  const finalPdf = path.join(dir, 'final_refined_paper.pdf')
  await writeText(path.join(dir, 'final_refined_paper.tex'), currentTex)
  await fs.copyFile(validPdf, finalPdf)
  log.info(`Refinement complete. Final reviewer score: ${currentScore}`)
  return finalPdf
}
