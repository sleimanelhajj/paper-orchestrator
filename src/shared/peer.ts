import type { ProviderId } from './ipc'

export const panel = [
  { id: 'novelty', name: 'Originality', focus: 'Prior work and the claimed contribution' },
  { id: 'methods', name: 'Methods', focus: 'Design, controls and reproducibility' },
  { id: 'claims', name: 'Evidence', focus: 'Results, reasoning and overstatement' }
] as const
export type Reviewer = typeof panel[number]['id']
export type Assessment = 'close' | 'partial' | 'distinct' | 'unclear'
export type Severity = 'major' | 'minor' | 'strength'
export interface DraftPage { number: number; label: string; text: string }
export interface Draft { name: string; pages: DraftPage[]; truncated: boolean; terms: string[] }
export interface ReviewFinding {
  page: number
  quote: string
  severity: Severity
  issue: string
  action: string
  comparison?: { paper: number; quote: string; location: string; overlap: string; difference: string; verdict: Assessment }
}
export interface Opinion {
  reviewer: Reviewer
  provider: ProviderId
  model: string
  findings: ReviewFinding[]
  error?: string
  discarded: number
}
export interface PriorPaper {
  title: string
  year: number | null
  doi?: string
  url?: string
  origin: string
  articleId?: string
  passages: { location: string; text: string }[]
}
export interface PeerRequest {
  projectId: string
  draft: Draft
  focus: string
  queries: string[]
  reviewers: Record<Reviewer, ProviderId>
}
export interface PeerReport extends PeerRequest {
  displayTitle?: string
  id: string
  createdAt: number
  opinions: Opinion[]
  prior: PriorPaper[]
  search: { index: string; term: string; found: number; error?: string }[]
  screened: number
}
export interface PeerStatus {
  projectId: string
  phase: 'search' | 'reading' | 'panel' | 'done' | 'failed'
  message: string
  completed: Reviewer[]
  reportId?: string
}
export interface PeerApi {
  rename(projectId: string,id:string,value:string):Promise<string>
  pick(): Promise<Draft | null>
  start(request: PeerRequest): Promise<PeerReport>
  status(projectId: string): Promise<PeerStatus | null>
  cancel(projectId: string): Promise<void>
  list(projectId: string): Promise<{ id: string; name: string; createdAt: number }[]>
  open(projectId: string, id: string): Promise<PeerReport>
  remove(projectId: string, id: string): Promise<void>
  exportReport(projectId: string, id: string): Promise<string | null>
  onStatus(listener: (status: PeerStatus) => void): () => void
}
