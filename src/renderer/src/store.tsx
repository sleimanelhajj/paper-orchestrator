import { createContext, useContext, useEffect, useReducer, useRef, type Dispatch, type ReactNode } from 'react'
import type { AppSettings, RunEvent, RunSummary, SkillInfo, StageId, StageStatus, ToolCheck, TemplateInfo } from '../../shared/ipc'
import type { CollectionProgress } from '../../shared/research'

export const STAGES: { id: StageId; label: string; blurb: string }[] = [
  { id: 'setup', label: 'Setup', blurb: 'Checking materials and preparing the run folder' },
  { id: 'outline', label: 'Outline', blurb: 'Planning the structure of the paper' },
  { id: 'literature', label: 'Literature', blurb: 'Finding and verifying related work' },
  { id: 'plotting', label: 'Figures', blurb: 'Drawing figures from the experiment log' },
  { id: 'writing', label: 'Writing', blurb: 'Drafting each section in LaTeX' },
  { id: 'refinement', label: 'Refinement', blurb: 'Reviewer-style critique and revision rounds' },
  { id: 'finalize', label: 'PDF', blurb: 'Compiling the final PDF' }
]

export const REVIEW_STAGES: typeof STAGES = [
  { id: 'setup', label: 'Search plan', blurb: 'Turning the question into search terms' },
  { id: 'literature', label: 'Search', blurb: 'Finding dated abstracts and removing duplicates' },
  { id: 'retrieval', label: 'Full-text retrieval', blurb: 'Checking access and collecting available papers' },
  { id: 'reading', label: 'Reading', blurb: 'Taking notes as each paper becomes available' },
  { id: 'writing', label: 'Synthesis', blurb: 'Comparing findings and drafting the review' },
  { id: 'verification', label: 'Verification', blurb: 'Checking the draft against the evidence' },
  { id: 'finalize', label: 'Report', blurb: 'Saving the review and reference files' }
]

export function canResumeReview(run: RunSummary): boolean {
  return run.kind === 'review' && !!run.resumable && (run.status === 'failed' || run.status === 'cancelled')
}

export interface LogLine {
  level: 'info' | 'warn' | 'error'
  message: string
  time: number
}
export interface AgentCall {
  key: string
  label: string
  role: string
  model: string
  startedAt: number
}
export interface StageState {
  status: StageStatus
  detail?: string
  /** When the status last changed (ms). Drives the "changed, not yet seen" mark. */
  changedAt?: number
  /** When the stage started running, and how long it took once finished (ms). */
  since?: number
  took?: number
}

export interface RunState {
  team?: Partial<Record<import('../../shared/ipc').ReviewAgentId, import('../../shared/ipc').ReviewAgentStatus>>
  paused?: boolean
  metrics?: import('../../shared/research').Metrics
  collection?: CollectionProgress
  collectionEtaAt?: number
  continueRequested?: boolean
  continueError?: string
  runId: string
  title: string
  startedAt: number
  stages: Record<StageId, StageState>
  logs: LogLine[]
  agents: AgentCall[]
  callsDone: number
  done?: { ok: boolean; pdfPath?: string; reviewPath?: string; wordPath?: string; runDir: string; error?: string }
  /** Stop was clicked; waiting for the run to wind down. */
  stopping?: boolean
  /** What was chosen on New paper (only for runs started in this session). */
  meta?: RunMeta
}

export interface RunMeta {
  projectId?: string
  kind?: 'paper' | 'review'
  template: string
  provider?: 'claude' | 'chatgpt'
  skills?: string[]
  outputDir: string
}

export type Screen = 'thesis' | 'peer' | 'notebook' | 'references' | 'copilot' | 'writer' | 'dashboard' | 'matrix' | 'gaps' | 'chat' | 'home' | 'review' | 'help' | 'new' | 'runs' | 'library' | 'setup' | 'settings' | 'run' | 'skills'

export interface AppState {
  screen: Screen
  currentRunId: string | null
  runs: Record<string, RunState>
  runTitles?: Record<string, string>
  setupLog: LogLine[]
  thesisRequest?: { projectId: string; target: 'writer' | 'review'; reviewId?: string; chapterId?: string; instruction?: string; quote?: string; propose?: boolean; thesisTitle?: string }
  settings: AppSettings | null
  tools: ToolCheck[] | null
  templates: TemplateInfo[]
  checking: boolean
  apiMissing: boolean
  skills: SkillInfo[]
  /** Per run: stage changes up to this time have been on screen in a focused window. Later ones stay marked. */
  seen: Record<string, number>
}

type Action =
  | { t: 'runTitle'; id: string; title: string }
  | { t: 'fromThesis'; request?: AppState['thesisRequest'] }
  | { t: 'screen'; screen: Screen; runId?: string }
  | { t: 'event'; e: RunEvent }
  | { t: 'runStarted'; runId: string; title: string; meta?: RunMeta }
  | { t: 'settings'; settings: AppSettings }
  | { t: 'tools'; tools: ToolCheck[] }
  | { t: 'checking'; v: boolean }
  | { t: 'templates'; templates: TemplateInfo[] }
  | { t: 'clearSetupLog' }
  | { t: 'stopping'; runId: string }
  | { t: 'continueReview'; runId: string; error?: string }
  | { t: 'skills'; skills: SkillInfo[] }
  | { t: 'ack'; runId: string; at: number }

const blankStages = (): RunState['stages'] =>
  Object.fromEntries([...STAGES, ...REVIEW_STAGES].map((s) => [s.id, { status: 'pending' as StageStatus }])) as RunState['stages']

export const newRunState = (runId: string, title = 'Run'): RunState => ({
  runId,
  title,
  startedAt: Date.now(),
  stages: blankStages(),
  logs: [],
  agents: [],
  callsDone: 0
})

export function reduce(s: AppState, a: Action): AppState {
  switch (a.t) {
    case 'runTitle': {
      const run = s.runs[a.id]
      return { ...s, runTitles: { ...s.runTitles, [a.id]: a.title },
        runs: run ? { ...s.runs, [a.id]: { ...run, title: a.title } } : s.runs }
    }
    case 'fromThesis':
      return { ...s, screen: a.request?.target ?? s.screen, thesisRequest: a.request }
    case 'screen':
      return { ...s, screen: a.screen, currentRunId: a.runId ?? s.currentRunId, thesisRequest: undefined }
    case 'ack':
      return (s.seen[a.runId] ?? 0) >= a.at ? s : { ...s, seen: { ...s.seen, [a.runId]: a.at } }
    case 'skills':
      return { ...s, skills: a.skills }
    case 'settings':
      return { ...s, settings: a.settings }
    case 'tools':
      return { ...s, tools: a.tools }
    case 'checking':
      return { ...s, checking: a.v }
    case 'templates':
      return { ...s, templates: a.templates }
    case 'clearSetupLog':
      return { ...s, setupLog: [] }
    case 'runStarted':
      return {
        ...s,
        screen: 'run',
        currentRunId: a.runId,
        runs: { ...s.runs, [a.runId]: { ...(s.runs[a.runId] ?? newRunState(a.runId, a.title)), title: a.title, meta: a.meta } }
      }
    case 'continueReview': {
      const r = s.runs[a.runId]
      if (!r?.collection || r.done || r.stopping) return s
      return { ...s, runs: { ...s.runs, [a.runId]: { ...r, continueRequested: !a.error, continueError: a.error } } }
    }
    case 'stopping': {
      const r = s.runs[a.runId]
      return r && !r.done ? { ...s, runs: { ...s.runs, [a.runId]: { ...r, stopping: true } } } : s
    }
    case 'event': {
      const e = a.e
      if (e.runId === 'setup') {
        if (e.type !== 'log') return s
        return { ...s, setupLog: [...s.setupLog.slice(-400), { level: e.level, message: e.message, time: e.time }] }
      }
      const prev = s.runs[e.runId] ?? newRunState(e.runId)
      let run: RunState = prev
      if (e.type === 'resumed') {
        // The engine reuses the run ID and can send events before resumeReview resolves.
        run = { ...newRunState(e.runId, prev.title), meta: prev.meta }
      } else if (prev.done) {
        return s
      } else if (e.type === 'reviewAgent') {
        run = { ...prev, team: { ...prev.team, [e.agent]: e.state } }
      } else if (e.type === 'progress') {
        const eta = e.collection?.etaSeconds
        run = {
          ...prev, metrics: e.metrics, paused: e.paused, collection: e.collection,
          collectionEtaAt: eta && eta > 0 && !e.paused ? Date.now() + eta * 1000 : undefined
        }
      } else if (e.type === 'stage') {
        const old = prev.stages[e.stage]
        const now = Date.now()
        const changed = old?.status !== e.status
        const since = e.status === 'running' ? (old?.status === 'running' ? old.since : now) : old?.since
        // Retrieval can finish, then reopen for replacement papers while reading continues.
        const took = e.status === 'done' && old?.status === 'running' && since !== undefined
          ? (old.took ?? 0) + now - since : old?.took
        run = {
          ...prev,
          stages: {
            ...prev.stages,
            [e.stage]: { status: e.status, detail: e.detail ?? old?.detail, changedAt: changed ? now : old?.changedAt, since, took }
          }
        }
      } else if (e.type === 'log') {
        run = { ...prev, logs: [...prev.logs.slice(-1500), { level: e.level, message: e.message, time: e.time }] }
      } else if (e.type === 'llm') {
        if (e.phase === 'start') {
          const call: AgentCall = {
            key: `${e.label}|${e.role}|${Math.random().toString(36).slice(2, 7)}`,
            label: e.label,
            role: e.role,
            model: e.model,
            startedAt: Date.now()
          }
          run = { ...prev, agents: [...prev.agents, call] }
        } else {
          const i = prev.agents.findIndex((c) => c.label === e.label && c.role === e.role)
          run = {
            ...prev,
            agents: i >= 0 ? prev.agents.filter((_, j) => j !== i) : prev.agents,
            callsDone: prev.callsDone + 1
          }
        }
      } else if (e.type === 'done') {
        // a step still "running" when the run ends didn't finish: show it as failed/stopped
        const stages = Object.fromEntries(
          Object.entries(prev.stages).map(([id, st]) => [id, st.status === 'running' && !e.ok ? { ...st, status: 'failed' as StageStatus, changedAt: Date.now() } : st])
        ) as RunState['stages']
        run = { ...prev, stages, agents: [], stopping: false, done: { ok: e.ok, pdfPath: e.pdfPath, reviewPath: e.reviewPath, wordPath: e.wordPath, runDir: e.runDir, error: e.error } }
      }
      return { ...s, runs: { ...s.runs, [e.runId]: run } }
    }
  }
}

interface Ctx {
  state: AppState
  dispatch: Dispatch<Action>
  recheck: () => Promise<ToolCheck[] | null>
  reloadSettings: () => Promise<void>
}
const StoreCtx = createContext<Ctx>(null as unknown as Ctx)
export const useStore = (): Ctx => useContext(StoreCtx)

export const hasApi = (): boolean => typeof window !== 'undefined' && !!window.api

/** Is the chosen provider's CLI signed in and LaTeX available? */
export function setupReady(tools: ToolCheck[] | null, provider?: string): boolean {
  if (!tools) return false
  const ok = (id: string): boolean => tools.find((t) => t.id === id)?.state === 'ok'
  const cli = provider ? ok(provider === 'chatgpt' ? 'codex' : 'claude') : ok('claude') || ok('codex')
  return cli && ok('latex')
}

export function StoreProvider({ children }: { children: ReactNode }): JSX.Element {
  const [state, dispatch] = useReducer(reduce, {
    screen: 'dashboard',
    currentRunId: null,
    runs: {},
    setupLog: [],
    settings: null,
    tools: null,
    templates: [],
    checking: false,
    apiMissing: !hasApi(),
    skills: [],
    seen: {}
  } as AppState)
  const started = useRef(false)

  const checkId = useRef(0)
  const recheck = async (): Promise<ToolCheck[] | null> => {
    if (!hasApi()) return null
    const check = ++checkId.current
    dispatch({ t: 'checking', v: true })
    try {
      const tools = await window.api.checkTools()
      if (checkId.current === check) dispatch({ t: 'tools', tools })
      return tools
    } finally {
      if (checkId.current === check) dispatch({ t: 'checking', v: false })
    }
  }
  const reloadSettings = async (): Promise<void> => {
    if (!hasApi()) return
    dispatch({ t: 'settings', settings: await window.api.getSettings() })
  }

  useEffect(() => {
    if (!hasApi() || started.current) return
    started.current = true
    const off = window.api.onRunEvent((e) => dispatch({ t: 'event', e }))
    void (async () => {
      const [settings, templates, skills] = await Promise.all([window.api.getSettings(), window.api.listTemplates(), window.api.listSkills().catch(() => [])])
      dispatch({ t: 'settings', settings })
      dispatch({ t: 'templates', templates })
      dispatch({ t: 'skills', skills })
      await recheck().catch(() => null)
    })()
    return () => {
      off()
      started.current = false
    }
  }, [])

  return <StoreCtx.Provider value={{ state, dispatch, recheck, reloadSettings }}>{children}</StoreCtx.Provider>
}
