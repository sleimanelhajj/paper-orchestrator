/**
 * Contract between the Electron main process and the renderer (UI).
 * The preload script exposes `window.api` with exactly the shape of `PaperApi`.
 */
import type { ProviderId, Role, StageId, StageStatus } from '../engine/types'

export type { ProviderId, Role, StageId, StageStatus }

/** Model to use for each role, per provider. Empty string = let the CLI use its own default model. */
export type RoleModels = Record<Role, string>

export interface AppSettings {
  provider: ProviderId
  models: Record<ProviderId, RoleModels>
  /** Folder where every run's folder (and its final_paper.pdf) is created. */
  outputDir: string
  semanticScholarApiKey: string
  usePlotting: boolean
  maxReflections: number
  plottingCriticRounds: number
  concurrency: number
  /** Overrides for tool locations; empty = auto-detect. */
  latexPath: string
  pythonPath: string
}

export const DEFAULT_MODELS: Record<ProviderId, RoleModels> = {
  claude: {
    planner: 'opus',
    critic: 'opus',
    writer: 'sonnet',
    researcher: 'sonnet',
    plotter: 'sonnet',
    fast: 'haiku'
  },
  chatgpt: {
    planner: '',
    critic: '',
    writer: '',
    researcher: '',
    plotter: '',
    fast: ''
  }
}

export type CheckState = 'ok' | 'missing' | 'not-signed-in' | 'error' | 'checking'

export interface ToolCheck {
  id: 'claude' | 'codex' | 'latex' | 'python'
  label: string
  state: CheckState
  /** e.g. version string, path, or error text */
  detail: string
  /** True if the app can install it for the user with installTool(id). */
  installable: boolean
  /** True if the app can open a sign-in window for it with signIn(id). */
  canSignIn: boolean
}

export interface TemplateInfo {
  id: string // folder name, e.g. "cvpr2025"
  name: string // display name, e.g. "CVPR 2025"
  builtIn: boolean
}

export interface StartRunRequest {
  title: string // used for the run folder name
  /** Folder with the user's materials. Must contain the idea file and experimental log. */
  materialsDir: string
  ideaFile: string // file name inside materialsDir
  experimentalLogFile: string // file name inside materialsDir
  templateId: string
  provider: ProviderId
  /** Overrides AppSettings.outputDir for this run when non-empty. */
  outputDir: string
  usePlotting: boolean
  researchCutoff: string // "YYYY-MM"
}

export type RunEvent =
  | { type: 'stage'; runId: string; stage: StageId; status: StageStatus; detail?: string }
  | { type: 'log'; runId: string; level: 'info' | 'warn' | 'error'; message: string; time: number }
  | { type: 'llm'; runId: string; label: string; role: Role; model: string; phase: 'start' | 'end'; ms?: number }
  | { type: 'done'; runId: string; ok: boolean; pdfPath?: string; runDir: string; error?: string }

export interface RunSummary {
  runId: string
  title: string
  runDir: string
  startedAt: number
  status: 'running' | 'done' | 'failed' | 'cancelled'
  pdfPath?: string
}

export interface PaperApi {
  getSettings(): Promise<AppSettings>
  saveSettings(s: AppSettings): Promise<AppSettings>
  checkTools(): Promise<ToolCheck[]>
  /** Install a missing tool (claude, codex, latex=tectonic). Progress arrives as log events with runId "setup". */
  installTool(id: ToolCheck['id']): Promise<ToolCheck>
  /** Opens a terminal window where the user signs in (claude / codex login). */
  signIn(id: 'claude' | 'codex'): Promise<void>
  listTemplates(): Promise<TemplateInfo[]>
  pickFolder(title: string): Promise<string | null>
  listFiles(dir: string): Promise<string[]>
  startRun(req: StartRunRequest): Promise<string> // returns runId
  cancelRun(runId: string): Promise<void>
  listRuns(): Promise<RunSummary[]>
  openPath(p: string): Promise<void>
  onRunEvent(cb: (e: RunEvent) => void): () => void
  appVersion(): Promise<string>
}

export const IPC = {
  getSettings: 'settings:get',
  saveSettings: 'settings:save',
  checkTools: 'tools:check',
  installTool: 'tools:install',
  signIn: 'tools:signin',
  listTemplates: 'templates:list',
  pickFolder: 'dialog:pickFolder',
  listFiles: 'fs:listFiles',
  startRun: 'run:start',
  cancelRun: 'run:cancel',
  listRuns: 'run:list',
  openPath: 'shell:openPath',
  runEvent: 'run:event',
  appVersion: 'app:version'
} as const
