import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_PROJECT, type Article, type Project, type ResearchAction, type ResearchMode, type Workspace } from '../../shared/research'
import { AnalysisSessions, keepAnalyses } from './analysis-sessions'
import { useStore } from './store'

const initial: Workspace = {
  projects: [{ id: DEFAULT_PROJECT, name: 'My research', createdAt: 0, memory: '' }],
  articles: [], claims: [], results: []
}
export const errorMessage = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

interface ResearchState {
  workspace: Workspace
  project: Project
  articles: Article[]
  loading: boolean
  error: string
  busy: boolean
  scanning?: string
  refresh: () => Promise<void>
  update: (action: ResearchAction, done?: (next: Workspace) => void) => Promise<void>
  setProject: (id: string) => void
  openAnalysis: (mode: ResearchMode, ids: string[]) => void
  analyses: AnalysisSessions
  search: string
  setSearch: (q: string) => void
  libraryScope: 'all' | 'full'
  setLibraryScope: (s: 'all' | 'full') => void
}

const Context = createContext<ResearchState>(null!)
export const useResearch = (): ResearchState => useContext(Context)

export default function ResearchProvider({ children }: { children: ReactNode }): JSX.Element {
  const { state, dispatch } = useStore()
  const [workspace, setWorkspace] = useState<Workspace>(initial)
  const [projectId, change] = useState(() => localStorage.getItem('research.project') ?? DEFAULT_PROJECT)
  const [analyses] = useState(() => new AnalysisSessions(
    query => window.api.research(query), () => window.api.cancelResearch(),
    result => setWorkspace(previous => ({ ...previous, results: [result, ...previous.results.filter(r => r.id !== result.id)] }))
  ))
  const [libraryScope, setLibraryScope] = useState<'all' | 'full'>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [scanning, setScanning] = useState<string>()
  const [error, setError] = useState('')
  const version = useRef(0)
  const completed = Object.values(state.runs).filter(r => !!r.done).length
  const project = workspace.projects.find(p => p.id === projectId) ?? workspace.projects[0]
  const articles = useMemo(() => workspace.articles.filter(a => a.projects.includes(project.id))
    .map(a => ({ ...a, runs: a.runs.filter(r => r.projectId === project.id) })), [workspace, project.id])
  const refresh = useCallback(async () => {
    const request = ++version.current
    try {
      const latest = await window.api.workspace()
      if (request === version.current) { setWorkspace(prev => keepAnalyses(latest, prev)); setError('') }
    } catch (e) {
      if (request === version.current) setError(errorMessage(e))
    } finally {
      if (request === version.current) setLoading(false)
    }
  }, [])
  useEffect(() => { void refresh() }, [refresh, completed, state.runTitles])
  const setProject = useCallback((id: string) => {
    localStorage.setItem('research.project', id)
    change(id)
    setSearch('')
    setLibraryScope('all')
    dispatch({ t: 'screen', screen: 'dashboard' })
  }, [dispatch])
  const update = useCallback(async (action: ResearchAction, done?: (next: Workspace) => void) => {
    if (action.type === 'linkFolders') setScanning(action.projectId)
    setBusy(true)
    try {
      const next = await window.api.updateResearch(action)
      ++version.current
      setLoading(false)
      setWorkspace(prev => keepAnalyses(next, prev))
      setError('')
      done?.(next)
      if (action.type === 'project' && !action.id) setProject(next.projects[next.projects.length - 1].id)
    } finally {
      if (action.type === 'linkFolders') setScanning(undefined)
      setBusy(false)
    }
  }, [setProject])
  const openAnalysis = useCallback((mode: ResearchMode, ids: string[]) => {
    analyses.select({ projectId: project.id, mode }, ids)
    dispatch({ t: 'screen', screen: mode })
  }, [analyses, project.id, dispatch])
  return <Context.Provider value={{ workspace, project, articles, refresh, update, analyses, openAnalysis, search,
    setSearch, libraryScope, setLibraryScope, loading, error, busy, scanning, setProject }}>{children}</Context.Provider>
}
