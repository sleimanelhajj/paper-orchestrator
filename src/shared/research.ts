export const DEFAULT_PROJECT = 'general'
export interface PaperFolder {
  path: string
  ids: string[]
  skipped: number
  problems: string[]
  scannedAt: number
}
export interface Project {
  paperFolders?: PaperFolder[]
  id: string
  name: string
  memory: string
  createdAt: number
}
export interface Article {
  displayTitle?: string
  id: string
  title: string
  authors: string[]
  year: number | null
  venue: string
  doi?: string
  abstract: string
  file?: string
  access: 'Full text' | 'Partial text' | 'Abstract only' | 'Missing'
  origin: 'local' | 'web'
  pages?: number
  total?: number
  reason?: string
  projects: string[]
  starred: boolean
  addedAt: number
  runs: { id: string; title: string; projectId: string; notes?: string }[]
}
export interface Claim {
  heading?: string
  passages?: Passage[]
  text: string
  runId: string
  ids: string[]
}
export type ResearchMode = 'chat' | 'matrix' | 'gaps'
export interface Passage {
  articleId: string
  location: string
  text: string
}
export interface Insight {
  kind?: 'limitation' | 'conflict' | 'future work'
  covered?: string
  question?: string
  test?: string
  title: string
  answer: string
  method?: string
  dataset?: string
  limitation?: string
  sources: Passage[]
}
export interface ResearchResult {
  displayTitle?: string
  gapCoverage?: { readable: number; abstractOnly: number }
  id: string
  projectId: string
  mode: ResearchMode
  prompt: string
  items: Insight[]
  scope: string[]
  createdAt: number
}
export interface Workspace {
  projects: Project[]
  articles: Article[]
  claims: Claim[]
  results: ResearchResult[]
}
export type ResearchAction =
  | { type: 'linkFolders'; paths: string[]; projectId: string }
  | { type: 'unlinkFolder'; path: string; projectId: string }
  | { type: 'analysisTitle'; id: string; value: string; projectId: string }
  | { type: 'displayTitle'; id: string; value: string }
  | { type: 'project'; id?: string; name: string; memory: string }
  | { type: 'star'; id: string; value: boolean }
  | { type: 'share'; ids: string[]; projectId: string }
  | { type: 'import'; files: string[]; projectId: string }
  | { type: 'attach'; id: string; file: string }
  | { type: 'retry'; id: string }
export interface ResearchQuery {
  provider?: import('./ipc').ProviderId
  mode: ResearchMode
  projectId: string
  ids: string[]
  prompt: string
}
export type Counter = 'searches' | 'screened' | 'downloaded' | 'analyzed' | 'excluded' | 'reused'
export type Metrics = Partial<Record<Counter, number>>

/** Counts include attempts in replacement batches. Only eligible readings count as usable. */
export interface CollectionProgress {
  total: number
  retrieved: number
  completed: number
  usable: number
  closing?: boolean
  etaSeconds?: number
}
