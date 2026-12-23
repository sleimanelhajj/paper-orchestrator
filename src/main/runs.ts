/**
 * Run manager. Decision: ONE run at a time (a second start is rejected with a clear error),
 * because all LLM calls share the user's CLI session and plan limits.
 */
import { app, type WebContents } from 'electron'
import { promises as fs, existsSync, appendFileSync, lstatSync } from 'fs'
import { join, relative, isAbsolute } from 'path'
import { contextPath, draftMaterials } from '../engine/context'
import { checkSources } from '../engine/evidence'
import { randomUUID } from 'crypto'
import { IPC, type RunEvent, type RunSummary, type StartRunRequest } from '../shared/ipc'
import type { Logger, RunContext, Toolchain } from '../engine/types'
import { CancelledError } from '../engine/types'
import { RunProgress } from '../engine/run-progress'
import { saveAtomic } from '../engine/research-cache'
import { DEFAULT_PROJECT } from '../shared/research'
import { cacheForRun } from './research'
import { runReview, validateReview } from '../engine/agents/review'
import { buildRunPaths, runPipeline } from '../engine/pipeline'
import { createLLMClient, ProviderAuthError, ProviderLimitError } from '../engine/llm'
import { detectToolchain, findCli } from '../engine/setup'
import { loadSkillsForRun } from '../engine/skills'
import { loadSettings } from './settings'
import { skillsDir } from './skills'
import { builtInTemplatesDir, resolveTemplate } from './templates'
import { writeDraft, type DraftVenue } from './venue-drafts'
import { parseTemplateMeta } from './templates-core'
import { friendlyError, markStaleRuns, runFolderName, runTitle, uniqueName } from './runs-core'
import { discardRecovery, recoveryDir, restoreRequest, saveRequest } from './review-recovery'

type Emit = (e: RunEvent) => void

let history: RunSummary[] = []
let loaded = false
let active: { runId: string; ctl: AbortController; progress: RunProgress } | null = null

const historyFile = (): string => join(app.getPath('userData'), 'runs.json')
export const toolsDir = (): string => join(app.getPath('userData'), 'tools')

let historyTail = Promise.resolve()
function saveHistory(): Promise<void> {
  const saved = historyTail.then(() => saveAtomic(historyFile(), history))
  historyTail = saved.catch(() => {})
  return saved
}

export async function renameRun(id: string, value: string): Promise<string> {
  await initRuns()
  const run = history.find(item => item.runId === id)
  if (!run) throw new Error('This run is no longer available.')
  const before = run.title
  run.title = runTitle(value)
  try { await saveHistory() }
  catch (e) { run.title = before; throw e }
  return run.title
}

export async function initRuns(): Promise<void> {
  if (loaded) return
  loaded = true
  try {
    const parsed = JSON.parse(await fs.readFile(historyFile(), 'utf8'))
    const r = markStaleRuns(Array.isArray(parsed) ? parsed : [])
    history = r.runs
    if (r.changed) await saveHistory().catch(() => {})
  } catch {
    history = []
  }
}

export async function listRuns(): Promise<RunSummary[]> {
  await initRuns()
  return [...history].sort((a, b) => b.startedAt - a.startedAt)
}

export function cancelRun(runId: string): void {
  if (active && active.runId === runId) active.ctl.abort()
}

// Closing the app must also stop the provider subprocesses for this run.
export function stopActiveRun(): void {
  active?.ctl.abort()
}

export function pauseRun(runId: string, paused: boolean): void {
  if (active?.runId === runId && typeof paused === 'boolean') active.progress.setPaused(paused)
}

export function continueReview(runId: string): void {
  if (!active || active.runId !== runId) throw new Error('This review is no longer collecting papers.')
  active.progress.continueReview()
}

async function copyMaterials(src: string, dest: string, warn: (m: string) => void): Promise<void> {
  let total = 0
  await fs.cp(src, dest, {
    recursive: true,
    filter: (s) => {
      const base = s.split(/[\\/]/).pop()
      if (base === 'node_modules' || base === '.git') return false
      try {
        const st = lstatSync(s)
        if (st.isSymbolicLink()) return false
        if (st.isFile()) total += st.size
      } catch {
        /* ignore */
      }
      return true
    }
  })
  if (total > 200 * 1024 * 1024) warn(`Materials folder is large (${Math.round(total / 1048576)} MB). Consider removing big files.`)
}

let starting = false

export async function startRun(req: StartRunRequest, wc: WebContents): Promise<string> {
  if (starting || active) throw new Error('A run is already in progress. Wait for it to finish or cancel it first.')
  starting = true
  try {
    return await prepareRun(req, wc)
  } finally {
    starting = false
  }
}

export async function resumeReview(runId: string, wc: WebContents): Promise<string> {
  if (starting || active) throw new Error('Finish the active run before resuming a review.')
  starting = true
  try {
    await initRuns()
    const summary = history.find(r => r.runId === runId)
    if (!summary?.resumable) throw new Error('No recovery data is available for this review.')
    const dir = recoveryDir(app.getPath('userData'), runId)
    const req = await restoreRequest(dir, summary).catch(() => {
      throw new Error('Could not restore this review. Check that the original run folder and recovery data are available.')
    })
    return await prepareRun(req, wc, summary)
  } finally {
    starting = false
  }
}

async function prepareRun(req: StartRunRequest, wc: WebContents, previous?: RunSummary): Promise<string> {
  await initRuns()
  if (req.provider !== 'claude' && req.provider !== 'chatgpt') throw new Error('Choose Claude or ChatGPT.')
  const settings = await loadSettings()
  const outputDir = previous?.runDir ?? (req.outputDir?.trim() || settings.outputDir)
  const runId = previous?.runId ?? randomUUID()
  const emit: Emit = (e) => {
    if (!wc.isDestroyed()) wc.send(IPC.runEvent, e)
  }

  const sources = checkSources(req, req.kind === 'review')
  let templateDir: string | DraftVenue | null = null
  let toolchain: Toolchain | undefined
  if (req.kind === 'review') {
    const review = validateReview(req)
    if (review.contextDir && !previous) await contextPath(review.contextDir)
  } else {
    templateDir = await resolveTemplate(req.templateId)
    if (!templateDir) throw new Error(`Template "${req.templateId}" was not found.`)
    const templateMeta = typeof templateDir === 'string'
      ? parseTemplateMeta(await fs.readFile(join(templateDir, 'template.json'), 'utf8').catch(() => null)) : null
    const engine = templateMeta?.engine === 'pdflatex' ? 'pdflatex' : undefined
    // Check the compiler before charging any model calls.
    toolchain = await detectToolchain({
      latexPath: settings.latexPath || undefined,
      pythonPath: settings.pythonPath || undefined,
      toolsDir: toolsDir(),
      engine
    })
    if (!toolchain.latex) {
      throw new Error(
        engine ? (templateMeta?.name ?? req.templateId) + ' needs pdfLaTeX and BibTeX. Open Setup and install MiKTeX.'
          : 'Full papers need LaTeX and BibTeX. Open Setup and install Tectonic.'
      )
    }
    req.materialsDir = await contextPath(req.materialsDir)
    if (!req.generateMaterials && [req.ideaFile, req.experimentalLogFile].some(f => !f || /[\\/:]/.test(f) || f === '.' || f === '..'))
      throw new Error('Choose an idea file and an experimental log file.')
  }
  const title = previous?.title ?? (req.kind === 'review' ? req.topic.trim().replace(/\s+/g, ' ').slice(0, 140) : req.title)
  const cliId = req.provider === 'claude' ? 'claude' : 'codex'
  const cliPath = await findCli(cliId)
  if (!cliPath) {
    throw new Error(
      `The ${req.provider === 'claude' ? 'Claude Code' : 'OpenAI Codex'} CLI was not found. Open Setup and install it, then sign in.`
    )
  }

  if (!previous) await fs.mkdir(outputDir, { recursive: true })
  if (req.kind !== 'review' && !req.generateMaterials) {
    const rel = relative(req.materialsDir, await fs.realpath(outputDir))
    if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..\\') && !rel.startsWith('../'))
      throw new Error('Choose a save location outside your materials folder to avoid copying a run into itself.')
  }
  const runDir = previous?.runDir ?? join(outputDir, uniqueName(runFolderName(title, new Date()), (n) => existsSync(join(outputDir, n))))
  if (!previous) await fs.mkdir(runDir, { recursive: true })

  const projectId = req.projectId ?? DEFAULT_PROJECT
  const ctl = new AbortController()
  const progress = new RunProgress(ctl.signal, (metrics, paused, collection) => emit({ type: 'progress', runId, metrics, paused, collection }))
  const summary: RunSummary = { runId, title, kind: req.kind ?? 'paper', runDir, startedAt: Date.now(), status: 'running',
    projectId, metrics: progress.metrics, provider: req.provider, resumable: req.kind === 'review' }
  const checkpointDir = recoveryDir(app.getPath('userData'), runId)
  if (req.kind === 'review' && !previous) await saveRequest(checkpointDir, summary, req)
  const position = previous ? history.indexOf(previous) : history.length
  history[position] = summary
  try {
    await saveHistory()
  } catch (e) {
    if (previous) history[position] = previous
    else {
      history.pop()
      if (req.kind === 'review') await discardRecovery(checkpointDir)
    }
    throw e
  }
  active = { runId, ctl, progress }
  if (previous) emit({ type: 'resumed', runId })

  const logFile = join(runDir, 'run.log')
  const write = (level: 'info' | 'warn' | 'error', message: string): void => {
    const time = Date.now()
    try {
      appendFileSync(logFile, `[${new Date(time).toISOString()}] ${level.toUpperCase()} ${message}\n`)
    } catch {
      /* ignore */
    }
    emit({ type: 'log', runId, level, message, time })
  }
  const log: Logger = {
    agent: (agent, status, detail) => emit({ type: 'reviewAgent', runId, agent, state: { status, detail } }),
    collection: progress.collection,
    checkpoint: progress.checkpoint,
    count: progress.count,
    info: (m) => write('info', m),
    warn: (m) => write('warn', m),
    error: (m) => write('error', m),
    stage: (stage, status, detail) => {
      if (req.kind === 'review' && (stage === 'writing' || stage === 'verification' || stage === 'finalize')) progress.finishCollection()
      write('info', `[${stage}] ${status}${detail ? ' - ' + detail : ''}`)
      emit({ type: 'stage', runId, stage, status, detail })
    }
  }

  // run in the background
  void (async () => {
    let pdfPath: string | undefined
    let error: string | undefined
    try {
      const llm = createLLMClient({
        checkpoint: progress.checkpoint,
        provider: req.provider,
        models: settings.models[req.provider],
        signal: ctl.signal,
        workDir: runDir,
        maxParallel: settings.concurrency,
        isolateRequests: req.kind === 'review',
        cliPaths: { claude: req.provider === 'claude' ? cliPath : null, codex: req.provider === 'chatgpt' ? cliPath : null },
        onCall: (e) => emit({ type: 'llm', runId, label: e.label, role: e.role, model: e.model, phase: e.phase, ms: e.ms }),
        onNotice: (m) => log.warn(m)
      })
      const cache = await cacheForRun(projectId, req.provider, settings.models[req.provider].researcher,
        req.kind === 'review' && req.libraryScope === 'all')
      const skills = await loadSkillsForRun(skillsDir(), req.skillIds)
      await progress.checkpoint()
      if (skills.length) log.info(`Writing skills: ${skills.map(s => s.name).join(', ')}`)
      if (req.kind === 'review') {
        if (previous) log.info('Resuming the review from the last saved checkpoint.')
        summary.reviewPath = await runReview(req, { llm, log, cache, skills, signal: ctl.signal, runDir,
          resume: !!previous, checkpointDir, continueWithCollected: progress.continueWithCollected,
          apiKey: settings.semanticScholarApiKey || undefined })
        summary.wordPath = join(runDir, 'review.docx')
        summary.status = 'done'
        summary.resumable = false
        return
      }
      if (!templateDir || !toolchain) throw new Error('Choose a template.')
      log.stage('setup', 'running', 'Preparing files')
      const raw = join(runDir, 'raw_materials')
      if (req.generateMaterials) {
        await draftMaterials(req.materialsDir, req.title, { runDir, llm, log, signal: ctl.signal })
        const figures = join(req.materialsDir, 'figures')
        if ((await fs.lstat(figures).catch(() => null))?.isDirectory()) {
          await copyMaterials(figures, join(raw, 'figures'), m => log.warn(m))
        }
      } else {
        await copyMaterials(req.materialsDir, raw, m => log.warn(m))
      }
      const ctx: RunContext = {
        cache,
        llm,
        log,
        signal: ctl.signal,
        paths: req.generateMaterials ? buildRunPaths(runDir, 'idea.md', 'experimental_log.md') :
          buildRunPaths(runDir, req.ideaFile, req.experimentalLogFile),
        settings: {
          sources,
          provider: req.provider,
          researchCutoff: req.researchCutoff,
          usePlotting: req.usePlotting,
          maxReflections: settings.maxReflections,
          plottingCriticRounds: settings.plottingCriticRounds,
          concurrency: settings.concurrency,
          semanticScholarApiKey: settings.semanticScholarApiKey || undefined,
          toolchain,
          skills
        }
      }
      const source = typeof templateDir === 'string' ? templateDir :
        await writeDraft(templateDir, join(runDir, 'venue'), builtInTemplatesDir())
      await progress.checkpoint()
      pdfPath = await runPipeline(ctx, source)
      summary.status = 'done'
      summary.pdfPath = pdfPath
    } catch (err) {
      const cancelled = ctl.signal.aborted || err instanceof CancelledError
      ctl.abort() // stop any sibling PDF, search or plotting work
      const kind = cancelled
        ? 'cancel'
        : err instanceof ProviderAuthError
          ? 'auth'
          : err instanceof ProviderLimitError
            ? 'limit'
            : undefined
      error = friendlyError(err, kind)
      summary.status = cancelled ? 'cancelled' : 'failed'
      write(cancelled ? 'warn' : 'error', error)
    } finally {
      progress.finishCollection()
      await saveHistory().then(async () => {
        if (summary.status === 'done' && req.kind === 'review') await discardRecovery(checkpointDir)
      }).catch(() => {})
      active = null
      emit({ type: 'done', runId, ok: summary.status === 'done', pdfPath, reviewPath: summary.reviewPath, wordPath: summary.wordPath, runDir, error })
    }
  })()

  return runId
}
