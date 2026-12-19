import type { ResearchMode, ResearchQuery, ResearchResult, Workspace } from '../../shared/research'

export type AnalysisId = Pick<ResearchQuery, 'projectId' | 'mode'>
export interface AnalysisTab {
  ids: string[]
  selection: string[]
  prompt: string
  filter: string
  runId: string
  sourceTab: boolean
  error: string
  result?: ResearchResult
}
export interface AnalysisStatus extends AnalysisId {
  phase: 'running' | 'stopping' | 'ready' | 'failed'
  provider?: ResearchQuery['provider']
}

export const tabKey = ({ projectId, mode }: AnalysisId): string => projectId + '/' + mode
export const inProgress = (status?: AnalysisStatus): boolean =>
  status?.phase === 'running' || status?.phase === 'stopping'

export function newTab(mode: ResearchMode, ids: string[], selection: string[] = [], result?: ResearchResult): AnalysisTab {
  return { ids, selection, prompt: result?.prompt ?? '', filter: '', runId: '', sourceTab: mode !== 'verify' || !!selection.length,
    error: '', result }
}

/** Workspace snapshots can still be in flight when a tool returns its saved result. */
export function keepAnalyses(next: Workspace, previous: Workspace): Workspace {
  const seen = new Set(next.results.map(r => r.id))
  const missing = previous.results.filter(r => !seen.has(r.id) && next.projects.some(p => p.id === r.projectId))
  return missing.length ? { ...next, results: [...missing, ...next.results] } : next
}

/** Owned by the window, never by a page. Only one IPC analysis may be active at a time. */
export class AnalysisSessions {
  private tabs = new Map<string, AnalysisTab>()
  private job?: AnalysisStatus
  private listeners = new Set<() => void>()
  constructor(
    private request: (query: ResearchQuery) => Promise<ResearchResult>,
    private cancel: () => Promise<unknown>,
    private saved: (result: ResearchResult) => void
  ) {}

  subscribe = (notify: () => void) => {
    this.listeners.add(notify)
    return () => { this.listeners.delete(notify) }
  }
  private notify() { this.listeners.forEach(fn => fn()) }
  status = () => this.job
  read = (id: AnalysisId) => this.tabs.get(tabKey(id))
  owns(id: AnalysisId) { return !!this.job && tabKey(this.job) === tabKey(id) }

  edit(id: AnalysisId, tab: AnalysisTab) {
    if (this.owns(id) && inProgress(this.job)) return
    this.tabs.set(tabKey(id), tab)
    this.notify()
  }
  select(id: AnalysisId, ids: string[]) {
    if (!ids.length) return
    const existing = this.read(id)
    if (existing && existing.ids.length === ids.length && existing.ids.every(x => ids.includes(x))) return
    this.edit(id, newTab(id.mode, [...ids], [...ids]))
  }
  seen(id: AnalysisId) {
    if (!this.owns(id) || inProgress(this.job)) return
    this.job = undefined
    this.notify()
  }

  async run(query: ResearchQuery, tab: AnalysisTab) {
    if (inProgress(this.job)) return
    const { projectId, mode, provider } = query
    const key = tabKey(query)
    const draft = { ...tab, ids: [...query.ids], error: '' }
    this.tabs.set(key, draft)
    this.job = { projectId, mode, provider, phase: 'running' }
    this.notify()
    try {
      const result = await this.request(query)
      if (tabKey(result) !== key) throw new Error('This analysis belongs to another project or tool.')
      this.tabs.set(key, { ...draft, result, prompt: mode === 'chat' ? '' : draft.prompt })
      this.job = { projectId, mode, phase: 'ready' }
      this.saved(result)
    } catch (e) {
      const error = (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      this.tabs.set(key, { ...draft, error: error || 'Analysis failed. Please retry.' })
      this.job = { projectId, mode, phase: 'failed' }
    }
    this.notify()
  }
  async stop(id: AnalysisId) {
    if (!this.owns(id) || this.job?.phase !== 'running') return
    const current = this.job
    const stopping: AnalysisStatus = { ...current, phase: 'stopping' }
    this.job = stopping
    this.notify()
    try { await this.cancel() } catch {
      if (this.job !== stopping) return
      this.job = current
      const tab = this.read(id)
      if (tab) this.tabs.set(tabKey(id), { ...tab, error: 'Could not stop this analysis. Please try again.' })
      this.notify()
    }
  }
}
