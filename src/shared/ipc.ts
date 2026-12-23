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
  // Matched to the Claude setup. Accounts that lack one of these get the closest available model
  // automatically (see src/engine/llm/codex-models.ts).
  chatgpt: {
    planner: 'gpt-6.3-astra',
    critic: 'gpt-6.3-astra',
    writer: 'gpt-6.2-sol',
    researcher: 'gpt-6.2-sol',
    plotter: 'gpt-6.2-sol',
    fast: 'gpt-6-luna'
  }
}

export type CheckState = 'ok' | 'missing' | 'not-signed-in' | 'error' | 'checking'

export interface ToolCheck {
  id: 'claude' | 'codex' | 'latex' | 'python' | 'pdflatex'
  label: string
  state: CheckState
  /** e.g. version string, path, or error text */
  detail: string
  /** True if the app can install it for the user with installTool(id). */
  installable: boolean
  /** True if the app can open a sign-in window for it with signIn(id). */
  canSignIn: boolean
}

export type VenueKind = 'conference' | 'journal'

export interface TemplateInfo {
  id: string // folder name, e.g. "cvpr2025"
  /** Display name with its kind, e.g. "ISMB/ECCB 2027 (Conference)". */
  name: string
  builtIn: boolean
  /** From the template's template.json; absent for templates without one. */
  keywords?: string
  draft?: boolean
  engine?: 'pdflatex'
  kind?: VenueKind
  /** Field grouping for the picker, e.g. "Bioinformatics" or "AI and machine learning". */
  field?: string
  /** One line: page limit, review type, format notes. */
  summary?: string
}

export interface SourceOptions {
  indexes?: string[]
  projectId?: string
  downloadPdfs?: boolean
  openAccessOnly?: boolean
  localPdfs?: string[]
}

export interface ReviewSources extends SourceOptions {
  pdfFolders?: string[]
  libraryScope?: 'project' | 'all'
  localOnly?: boolean
}

export interface ReviewOptions extends ReviewSources {
  reviewFormat?: 'review' | 'paper' | 'thesis'
  thesisSections?: 3 | 5 | 7
  deep?: boolean
  thorough?: boolean
  fullTextOnly?: boolean
  topic: string
  focus?: string
  contextDir?: string
  fromYear?: number
  researchCutoff: string
  maxSources: 10 | 20 | 40
}

export interface ReviewRequest extends ReviewOptions {
  kind: 'review'
  skillIds?: string[]
  provider: ProviderId
  outputDir: string
}

export interface PaperRequest extends SourceOptions {
  kind?: 'paper'
  title: string // used for the run folder name
  /** Pick the two input files or draft both from this directory. */
  materialsDir: string
  generateMaterials?: boolean
  ideaFile: string // file name inside materialsDir
  experimentalLogFile: string // file name inside materialsDir
  templateId: string
  provider: ProviderId
  /** Overrides AppSettings.outputDir for this run when non-empty. */
  outputDir: string
  usePlotting: boolean
  researchCutoff: string // "YYYY-MM"
  /** Skills to apply to this paper. Omitted = every enabled skill. */
  skillIds?: string[]
}

export type StartRunRequest = PaperRequest | ReviewRequest

/** Writing guidance bundled with the app or imported by the user. */
export interface SkillInfo {
  id: string
  builtIn?: boolean
  author?: string
  name: string // from SKILL.md frontmatter `name`, else the file/folder name
  description: string // from frontmatter `description`, else first paragraph (may be '')
  enabled: boolean // applied to new papers by default
  addedAt: number
  /** Files in the skill folder that are fed to the model (SKILL.md first), relative paths. */
  files: string[]
  /** Characters of instructions sent to the model (after the size cap). */
  chars: number
  /** True when the skill's text was cut to fit the size cap. */
  truncated: boolean
}

export type SkillImportKind = 'file' | 'folder'

export type ReviewAgentId = 'supervisor' | 'search' | 'readers' | 'methods' | 'evidence' | 'gaps' | 'writer' | 'critic' | 'verification'
export interface ReviewAgentStatus {
  status: 'running' | 'done' | 'skipped' | 'fallback' | 'failed'
  detail?: string
}

export type RunEvent =
  | { type: 'reviewAgent'; runId: string; agent: ReviewAgentId; state: ReviewAgentStatus }
  | { type: 'resumed'; runId: string }
  | { type: 'progress'; runId: string; metrics: import('./research').Metrics; paused: boolean; collection?: import('./research').CollectionProgress }
  | { type: 'stage'; runId: string; stage: StageId; status: StageStatus; detail?: string }
  | { type: 'log'; runId: string; level: 'info' | 'warn' | 'error'; message: string; time: number }
  | { type: 'llm'; runId: string; label: string; role: Role; model: string; phase: 'start' | 'end'; ms?: number }
  | { type: 'done'; runId: string; ok: boolean; pdfPath?: string; reviewPath?: string; wordPath?: string; runDir: string; error?: string }

export interface RunSummary {
  resumable?: boolean
  provider?: ProviderId
  projectId?: string
  metrics?: import('./research').Metrics
  kind?: 'review' | 'paper'
  reviewPath?: string
  wordPath?: string
  runId: string
  title: string
  runDir: string
  startedAt: number
  status: 'running' | 'done' | 'failed' | 'cancelled'
  pdfPath?: string
}

export interface LibraryItem {
  title: string
  run: string
  file: string
  label: string
  origin: 'web' | 'local'
}

export interface PaperApi {
  studio: import('./studio').StudioApi
  peer: import('./peer').PeerApi
  references: import('./references').ReferenceApi
  workspace(): Promise<import('./research').Workspace>
  updateResearch(action: import('./research').ResearchAction): Promise<import('./research').Workspace>
  research(query: import('./research').ResearchQuery): Promise<import('./research').ResearchResult>
  passages(id: string, claim: string): Promise<import('./research').Passage[]>
  cancelRecovery(): Promise<void>
  cancelResearch(): Promise<void>
  pauseRun(id: string, paused: boolean): Promise<void>
  continueReview(id: string): Promise<void>
  resumeReview(id: string): Promise<string>
  getSettings(): Promise<AppSettings>
  saveSettings(s: AppSettings): Promise<AppSettings>
  checkTools(): Promise<ToolCheck[]>
  /** Install a missing tool (claude, codex, latex=tectonic). Progress arrives as log events with runId "setup". */
  installTool(id: ToolCheck['id']): Promise<ToolCheck>
  /** Opens a terminal window where the user signs in (claude / codex login). */
  signIn(id: 'claude' | 'codex'): Promise<void>
  listTemplates(): Promise<TemplateInfo[]>
  pickFolder(title: string): Promise<string | null>
  pickPdfFolders(): Promise<string[]>
  pickPdfs(): Promise<string[]>
  listLibrary(): Promise<LibraryItem[]>
  lastReviewPrompt(projectId?: string): Promise<string>
  listFiles(dir: string): Promise<string[]>
  startRun(req: StartRunRequest): Promise<string> // returns runId
  cancelRun(runId: string): Promise<void>
  listRuns(): Promise<RunSummary[]>
  renameRun(id: string, title: string): Promise<string>
  openPath(p: string): Promise<void>
  onRunEvent(cb: (e: RunEvent) => void): () => void
  askHelp(question: string, provider: ProviderId, screen?: string, history?: { question: string; answer: string }[]): Promise<string>
  cancelHelp(): Promise<void>
  appVersion(): Promise<string>
  listSkills(): Promise<SkillInfo[]>
  /** Opens a picker: 'file' = SKILL.md / .md / .txt / .zip, 'folder' = a skill folder. Null if cancelled. Throws a readable Error on a bad skill. */
  importSkill(kind: SkillImportKind): Promise<SkillInfo | null>
  setSkillEnabled(id: string, enabled: boolean): Promise<SkillInfo[]>
  removeSkill(id: string): Promise<SkillInfo[]>
  /** The instructions text exactly as the model will see it. */
  readSkill(id: string): Promise<string>
}

export const IPC = {
  workspace: 'research:list',
  updateResearch: 'research:edit',
  research: 'research:ask',
  passages: 'research:passages',
  cancelRecovery: 'research:cancel-recovery',
  cancelResearch: 'research:cancel',
  pauseRun: 'run:pause',
  continueReview: 'review:continue',
  resumeReview: 'review:resume',
  getSettings: 'settings:get',
  saveSettings: 'settings:save',
  checkTools: 'tools:check',
  installTool: 'tools:install',
  signIn: 'tools:signin',
  listTemplates: 'templates:list',
  pickFolder: 'dialog:pickFolder',
  pickPdfFolders: 'dialog:pickPdfFolders',
  pickPdfs: 'dialog:pickPdfs',
  listLibrary: 'library:list',
  lastReviewPrompt: 'review:lastPrompt',
  listFiles: 'fs:listFiles',
  startRun: 'run:start',
  cancelRun: 'run:cancel',
  listRuns: 'run:list',
  renameRun: 'run:rename',
  openPath: 'shell:openPath',
  runEvent: 'run:event',
  askHelp: 'help:ask',
  cancelHelp: 'help:cancel',
  appVersion: 'app:version',
  listSkills: 'skills:list',
  importSkill: 'skills:import',
  setSkillEnabled: 'skills:setEnabled',
  removeSkill: 'skills:remove',
  readSkill: 'skills:read'
} as const
