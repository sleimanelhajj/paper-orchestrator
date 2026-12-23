/**
 * Shared contracts for the paper-writing engine.
 *
 * Every pipeline agent (outline, literature, plotting, section writing, refinement)
 * receives a RunContext and talks to the model only through ctx.llm. Agents never
 * know which provider (Claude or ChatGPT) or which concrete model they are using:
 * they ask for a Role, and the provider router maps that role to a model.
 */

export type ProviderId = 'claude' | 'chatgpt'

/**
 * What kind of work a call is. The router maps each role to a model per provider.
 * Default mapping for Claude: planner/critic -> opus, writer/researcher/plotter -> sonnet, fast -> haiku.
 */
export type Role =
  | 'planner' // outline, high-level structure (strongest reasoning)
  | 'critic' // content refinement reviews, plot critique (strongest reasoning)
  | 'writer' // section writing
  | 'researcher' // literature review: query planning, relevance filtering, related-work writing
  | 'plotter' // generating plotting code
  | 'fast' // small parsing tasks (titles, short extractions)

export interface LLMRequest {
  role: Role
  /** System instruction. Optional. */
  system?: string
  /** The user prompt. Put all file contents inline in here. */
  prompt: string
  /** Absolute paths of images (png/jpg) the model should look at. */
  images?: string[]
  /** Short human-readable label for logs/progress, e.g. "outline", "section: Introduction". */
  label?: string
}

export interface LLMClient {
  /** Returns the raw text answer. Throws on failure after the provider's own retries. */
  complete(req: LLMRequest): Promise<string>
  /**
   * Asks for JSON and returns the parsed value. Implementations append a "respond with JSON only"
   * instruction, extract the first JSON object/array from the answer (``` fences allowed),
   * repair it with jsonrepair if needed, and retry up to 2 times on parse failure.
   */
  completeJSON<T = unknown>(req: LLMRequest): Promise<T>
}

export type StageId = 'setup' | 'outline' | 'literature' | 'retrieval' | 'reading' | 'plotting' | 'writing' | 'verification' | 'refinement' | 'finalize'
export type StageStatus = 'pending' | 'running' | 'done' | 'skipped' | 'failed'

export interface Logger {
  agent?(agent: import('../shared/ipc').ReviewAgentId, status: import('../shared/ipc').ReviewAgentStatus['status'], detail?: string): void
  collection?(state: import('../shared/research').CollectionProgress): void
  checkpoint?(): Promise<void>
  count?(metric: import('../shared/research').Counter, n?: number): void
  info(message: string): void
  warn(message: string): void
  error(message: string): void
  /** Report stage progress to the UI. `detail` is a short line like "3/7 sections written". */
  stage(stage: StageId, status: StageStatus, detail?: string): void
}

/** All file locations of one run. Mirrors the upstream PaperOrchestra layout. */
export interface RunPaths {
  /** The run folder, inside the user's chosen output folder. */
  baseDir: string
  /** baseDir/raw_materials — copy of the user's inputs (idea, experimental log, figures/). */
  rawMaterialsDir: string
  ideaFile: string // rawMaterialsDir/<idea file>
  experimentalLogFile: string // rawMaterialsDir/<experimental log file>
  /** baseDir/latex_writeup — the LaTeX template copied here, then filled in. */
  latexDir: string
  templateFile: string // latexDir/template.tex
  guidelinesFile: string // latexDir/guidelines.md
  figuresDir: string // latexDir/figures
  figuresInfoFile: string // latexDir/figures/info.json  -> [{ name, caption }]
  outlineFile: string // baseDir/outline.json
  /** baseDir/literature_agent_output: outline_v1.json, updated_template.tex, references.bib, citation_map.json */
  litOutputDir: string
  citationMapFile: string // litOutputDir/citation_map.json
  plottingResultsFile: string // baseDir/plotting_results.json
  rawDraftFile: string // latexDir/raw_draft_paper.tex
  refinementDir: string // baseDir/content_refinement_workdir
  finalPdf: string // baseDir/final_paper.pdf
  finalTexDir: string // baseDir/final_latex  (the final .tex + bib + figures, for the user to edit)
}

export interface Toolchain {
  /** Absolute path to tectonic.exe or pdflatex/latexmk. Null if none found. */
  latex: { kind: 'tectonic' | 'pdflatex'; path: string; bibtex?: string } | null
  /** Python with matplotlib, needed only for the plotting agent. */
  python: string | null
}

export interface RunSettings {
  sources?: import('../shared/ipc').SourceOptions
  provider: ProviderId
  /** "YYYY-MM": literature newer than this is excluded. */
  researchCutoff: string
  usePlotting: boolean
  maxReflections: number // default 3
  plottingCriticRounds: number // default 3
  /** Max parallel LLM calls inside a stage (e.g. literature searches). Default 3. */
  concurrency: number
  semanticScholarApiKey?: string
  toolchain: Toolchain
  skills?: import('./skills').WritingSkill[]
}

export interface RunContext {
  cache?: import('./research-cache').ResearchCache
  llm: LLMClient
  log: Logger
  signal: AbortSignal
  paths: RunPaths
  settings: RunSettings
}

/** Thrown by any agent when ctx.signal is aborted. */
export class CancelledError extends Error {
  constructor() {
    super('Run cancelled')
    this.name = 'CancelledError'
  }
}

export function throwIfCancelled(signal: AbortSignal): void {
  if (signal.aborted) throw new CancelledError()
}
