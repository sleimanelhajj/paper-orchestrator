import type { ProviderId } from './ipc'

export interface Protocol { include: string; exclude: string }
export type Verdict = 'pending' | 'eligible' | 'excluded' | 'unavailable' | 'rejected' | 'included'
export interface Decision {
  id: string
  verdict: Verdict
  reason: string
  at: number
}
export interface ScreeningRow extends Decision {
  duplicateOf?: string
  match?: 'DOI' | 'Title'
}
export interface Flow {
  identified: number
  duplicates: number
  pending: number
  screened: number
  excluded: number
  sought: number
  unavailable: number
  eligible: number
  assessed: number
  rejected: number
  included: number
}
export type Frequency = 'manual' | 'daily' | 'weekly'
export interface Match {
  id: string
  title: string
  doi?: string
  publicationDate?: string
  year: number | null
  venue: string
  abstract: string
}
export interface Alert {
  id: string
  query: string
  frequency: Frequency
  checked?: number
  error?: string
  matches: Match[]
}
export interface Revision {
  runId: string
  at: number
  folder: string
  added: string[]
  count: number
}
export interface MonitorView {
  protocol: Protocol
  rows: ScreeningRow[]
  flow: Flow
  alerts: Alert[]
  revisions: Revision[]
}
export type MonitorAction =
  | { type: 'protocol'; include: string; exclude: string }
  | { type: 'decide'; id: string; verdict: Verdict; reason: string }
  | { type: 'alert'; query: string; frequency: Frequency }
  | { type: 'frequency'; id: string; frequency: Frequency }
  | { type: 'remove' | 'check'; id: string }
  | { type: 'save' | 'dismiss'; id: string; match: string }
export interface ReviewBase {
  topic: string
  cutoff: string
  count: number
  revision: number
  candidates: string[]
}

export interface MonitorApi {
  get(projectId: string): Promise<MonitorView>
  act(projectId: string, action: MonitorAction): Promise<MonitorView>
  exportFlow(projectId: string): Promise<string | null>
  inspect(projectId: string, runId: string): Promise<ReviewBase>
  revise(projectId: string, runId: string, additions: string[], provider: ProviderId): Promise<MonitorView>
  cancel(): Promise<void>
  onChange(listener: (projectId: string) => void): () => void
}
