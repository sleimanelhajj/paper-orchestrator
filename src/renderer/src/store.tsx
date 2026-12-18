import { createContext, useContext, useEffect, useReducer, useRef, type Dispatch, type ReactNode } from 'react'
import type { AppSettings, RunEvent, StageId, StageStatus, ToolCheck, TemplateInfo } from '../../shared/ipc'

export const STAGES: { id: StageId; label: string; blurb: string }[] = [
  { id: 'setup', label: 'Setup', blurb: 'Checking materials and preparing the run folder' },
  { id: 'outline', label: 'Outline', blurb: 'Planning the structure of the paper' },
  { id: 'literature', label: 'Literature', blurb: 'Finding and verifying related work' },
  { id: 'plotting', label: 'Plotting', blurb: 'Generating figures from the experiment log' },
  { id: 'writing', label: 'Writing', blurb: 'Drafting each section in LaTeX' },
  { id: 'refinement', label: 'Refinement', blurb: 'Reviewer-style critique and revision rounds' },
  { id: 'finalize', label: 'Finalize', blurb: 'Compiling the final PDF' }
]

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
export interface RunState {
  runId: string
  title: string
  startedAt: number
  stages: Record<StageId, { status: StageStatus; detail?: string }>
  logs: LogLine[]
  agents: AgentCall[]
  callsDone: number
  done?: { ok: boolean; pdfPath?: string; runDir: string; error?: string }
  /** Stop was clicked; waiting for the run to wind down. */
  stopping?: boolean
}

export type Screen = 'new' | 'runs' | 'setup' | 'settings' | 'run'

export interface AppState {
  screen: Screen
  currentRunId: string | null
  runs: Record<string, RunState>
  setupLog: LogLine[]
  settings: AppSettings | null
  tools: ToolCheck[] | null
  templates: TemplateInfo[]
  checking: boolean
  apiMissing: boolean
}

type Action =
  | { t: 'screen'; screen: Screen; runId?: string }
  | { t: 'event'; e: RunEvent }
  | { t: 'runStarted'; runId: string; title: string }
  | { t: 'settings'; settings: AppSettings }
  | { t: 'tools'; tools: ToolCheck[] }
  | { t: 'checking'; v: boolean }
  | { t: 'templates'; templates: TemplateInfo[] }
  | { t: 'clearSetupLog' }
  | { t: 'stopping'; runId: string }

const blankStages = (): RunState['stages'] =>
  Object.fromEntries(STAGES.map((s) => [s.id, { status: 'pending' as StageStatus }])) as RunState['stages']

export const newRunState = (runId: string, title = 'Run'): RunState => ({
  runId,
  title,
  startedAt: Date.now(),
  stages: blankStages(),
  logs: [],
  agents: [],
  callsDone: 0
})

function reduce(s: AppState, a: Action): AppState {
  switch (a.t) {
    case 'screen':
      return { ...s, screen: a.screen, currentRunId: a.runId ?? s.currentRunId }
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
        runs: { ...s.runs, [a.runId]: s.runs[a.runId] ?? newRunState(a.runId, a.title) }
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
      if (e.type === 'stage') {
        run = { ...prev, stages: { ...prev.stages, [e.stage]: { status: e.status, detail: e.detail ?? prev.stages[e.stage]?.detail } } }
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
          Object.entries(prev.stages).map(([id, st]) => [id, st.status === 'running' && !e.ok ? { ...st, status: 'failed' as StageStatus } : st])
        ) as RunState['stages']
        run = { ...prev, stages, agents: [], stopping: false, done: { ok: e.ok, pdfPath: e.pdfPath, runDir: e.runDir, error: e.error } }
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
    screen: 'new',
    currentRunId: null,
    runs: {},
    setupLog: [],
    settings: null,
    tools: null,
    templates: [],
    checking: false,
    apiMissing: !hasApi()
  } as AppState)
  const started = useRef(false)

  const recheck = async (): Promise<ToolCheck[] | null> => {
    if (!hasApi()) return null
    dispatch({ t: 'checking', v: true })
    try {
      const tools = await window.api.checkTools()
      dispatch({ t: 'tools', tools })
      return tools
    } finally {
      dispatch({ t: 'checking', v: false })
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
      const [settings, templates] = await Promise.all([window.api.getSettings(), window.api.listTemplates()])
      dispatch({ t: 'settings', settings })
      dispatch({ t: 'templates', templates })
      const tools = await recheck()
      if (!setupReady(tools, settings.provider)) dispatch({ t: 'screen', screen: 'setup' })
    })()
    return () => {
      off()
      started.current = false
    }
  }, [])

  return <StoreCtx.Provider value={{ state, dispatch, recheck, reloadSettings }}>{children}</StoreCtx.Provider>
}
