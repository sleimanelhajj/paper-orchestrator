import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  Activity, ArrowRight, BookOpenCheck, BookOpenText, Database, Network, Boxes, Check, ChevronDown, ChevronRight,
  FileCheck2, NotebookPen, Quote, ScrollText, Sparkles, ListFilter,
  CircleHelp, FilePenLine, FileSearch, Folder, FolderPlus, LayoutDashboard, LibraryBig,
  Lightbulb, MessagesSquare, PanelLeftClose, PanelLeftOpen, Pause, PencilLine, Plug, Plus,
  Search, Settings2, TableProperties, X, type LucideIcon
} from 'lucide-react'
import { StoreProvider, useStore, hasApi, type Screen } from './store'
import { inProgress } from './analysis-sessions'
import ResearchProvider, { errorMessage, useResearch } from './research'
import type { Project, ResearchMode } from '../../shared/research'
import SetupScreen from './components/SetupScreen'
import Home from './components/Home'
import Dashboard from './components/Dashboard'
import Insights from './components/Insights'
import ReviewScreen from './components/ReviewScreen'
import HelpCenter from './components/HelpCenter'
import Library from './components/Library'
import HelpWidget from './components/HelpWidget'
import NewPaper from './components/NewPaper'
import RunView from './components/RunView'
import RunsScreen from './components/RunsScreen'
import SettingsScreen from './components/SettingsScreen'
import SkillsScreen from './components/SkillsScreen'
import { BrandMark, ThemeSwitch } from './components/ui'
import './desktop.css'
import Notebook from './components/Notebook'
import PeerReview from './components/PeerReview'
import Writer from './components/Writer'
import References from './components/References'
import Monitor from './components/Monitor'
import Inventory from './components/Inventory'
import Copilot from './components/Copilot'
import type { PeerStatus } from '../../shared/peer'
import type { InventoryStatus } from '../../shared/inventory'

type Entry = [Screen, string, LucideIcon]
const sections: [string, Entry[]][] = [
  ['Workspace', [['dashboard', 'Dashboard', LayoutDashboard], ['copilot', 'Research Copilot', Sparkles],
    ['library', 'Library', LibraryBig], ['notebook', 'Notebook & reader', NotebookPen], ['references', 'References', Quote], ['runs', 'Runs', Activity]]],
  ['Research', [['review', 'Literature review', FileSearch], ['peer', 'Review my draft', FileCheck2],
    ['inventory', 'Research inventory', Database], ['graph', 'Knowledge graph', Network],
    ['monitor', 'Review manager', ListFilter], ['matrix', 'Evidence matrix', TableProperties],
    ['gaps', 'Gap finder', Lightbulb], ['verify', 'Citation check', BookOpenCheck], ['chat', 'Ask papers', MessagesSquare]]],
  ['Writing', [['new', 'New paper', FilePenLine], ['writer', 'Manuscript', ScrollText], ['skills', 'Skills', Boxes]]],
  ['Application', [['setup', 'Setup', Plug], ['settings', 'Settings', Settings2], ['help', 'Help Center', CircleHelp]]]
]
const navigation: Entry[] = [...sections.flatMap(([, rows]) => rows), ['home', 'Getting started', BookOpenText]]
const insights: Screen[] = ['matrix', 'chat', 'gaps', 'verify']

function Popup({ title, children, close }: { title: string; children: ReactNode; close: () => void }): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const modal = ref.current!
    modal.showModal()
    modal.querySelector<HTMLElement>('input')?.focus()
    return () => modal.close()
  }, [])
  return <dialog className="desk-modal" ref={ref} onCancel={close} aria-label={title}>
    <header><h2>{title}</h2><button className="desk-icon" onClick={close} aria-label="Close"><X /></button></header>
    {children}
  </dialog>
}

function Projects({ close, editor, create }: { close: () => void; editor?: boolean; create?: boolean }): JSX.Element {
  const { workspace, project, setProject, update, busy } = useResearch()
  const [edit, setEdit] = useState<Project | 'new' | null>(create ? 'new' : editor ? project : null)
  const [error, fail] = useState('')
  const [draft, setDraft] = useState(() => ({ name: create ? '' : project.name, memory: create ? '' : project.memory }))
  const begin = (p?: Project): void => {
    setEdit(p || 'new')
    setDraft({ name: p?.name || '', memory: p?.memory || '' })
    fail('')
  }
  const save = async (): Promise<void> => {
    try {
      await update({ type: 'project', ...draft, id: edit && edit !== 'new' ? edit.id : undefined })
      close()
    } catch (e) { fail(errorMessage(e)) }
  }
  if (edit) return <Popup key="edit" title={edit === 'new' ? 'New project' : 'Project details'} close={close}>
    <form className="project-form" onSubmit={e => { e.preventDefault(); void save() }}>
      <label>Project name<input className="input" placeholder="e.g. Dissertation research" autoFocus required maxLength={80}
        value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
      <label>Project notes<textarea className="input" rows={6} value={draft.memory}
        placeholder="Research question, decisions and context for your analyses…"
        onChange={e => setDraft({ ...draft, memory: e.target.value })} /></label>
      <p className="hint">These notes stay with the project. Your provider receives them when you ask about papers or run an evidence analysis.</p>
      {error && <p className="alert" role="alert">{error}</p>}
      <footer><button type="button" className="btn" onClick={close}>Cancel</button>
        <button className="btn primary" disabled={busy || !draft.name.trim()}>{edit === 'new' ? 'Create project' : 'Save changes'}</button>
      </footer>
    </form>
  </Popup>
  return <Popup title="Projects" close={close}>
    <div className="project-list">{workspace.projects.map(p => {
      const count = workspace.articles.filter(a => a.projects.includes(p.id)).length
      return <div key={p.id} className={'project-choice' + (p.id === project.id ? ' selected' : '')}>
        <button onClick={() => { if (p.id !== project.id) setProject(p.id); close() }}>
          <Folder size={18} /><span>{p.name}<small>{count} {count === 1 ? 'paper' : 'papers'}</small></span>
          {p.id === project.id && <Check size={16} />}
        </button>
        <button className="desk-icon" title="Edit project" aria-label={'Edit ' + p.name} onClick={() => begin(p)}><PencilLine /></button>
      </div>
    })}</div>
    <footer><button className="btn primary" onClick={() => begin()}><FolderPlus size={16} />New project</button></footer>
  </Popup>
}

function Palette({ close, go }: { close: () => void; go: (id: Screen) => void }): JSX.Element {
  const { articles, setSearch } = useResearch()
  const [value, query] = useState('')
  const q = value.trim().toLowerCase()
  const pages = navigation.filter(([, label]) => label.toLowerCase().includes(q))
  const papers = q ? articles.filter(p => [p.title, p.doi, ...p.authors].join(' ').toLowerCase().includes(q)).slice(0, 7) : []
  function show(title: string): void { setSearch(title); go('library'); close() }
  return <Popup title="Find in project" close={close}>
    <input className="input" type="search" aria-label="Find papers or tools" placeholder="Search papers, authors, DOI or tools…" value={value}
      onChange={e => query(e.target.value)} onKeyDown={e => {
        if (e.key !== 'Enter') return
        if (pages.length) { go(pages[0][0]); close() } else show(value)
      }} />
    <div className="palette-list">
      {pages.map(([id, title, Icon]) => <button key={id} onClick={() => { go(id); close() }}><Icon />{title}<ChevronRight /></button>)}
      {papers.map(p => <button key={p.id} onClick={() => show(p.title)}><BookOpenText /><span>{p.title}</span><ArrowRight /></button>)}
      {!pages.length && !papers.length && <p className="muted">No matching papers or tools in this project.</p>}
    </div>
  </Popup>
}

function Shell(): JSX.Element {
  const { state, dispatch } = useStore()
  const { project, workspace, articles, analyses, setProject, setLibraryScope, openAnalysis, loading, error, refresh } = useResearch()
  const job = useSyncExternalStore(analyses.subscribe, analyses.status)
  const jobLabel = job && navigation.find(n => n[0] === job.mode)?.[1]
  const openJob = () => {
    if (!job) return
    if (job.projectId !== project.id) setProject(job.projectId)
    dispatch({ t: 'screen', screen: job.mode })
  }
  const main = useRef<HTMLElement>(null)
  const [collapsed, collapse] = useState(() => localStorage.getItem('rail.collapsed') === 'yes')
  const [visited, setVisited] = useState<Partial<Record<Screen,boolean>>>({})
  const [reader, target] = useState<{project: string; articleId: string; page?: number; key: number}>()
  const [peer, setPeer] = useState<PeerStatus>()
  const [indexing, setIndexing] = useState<InventoryStatus | null>(null)
  useEffect(() => {
    let initial = true
    const off = window.api.inventory.onChange(s => { initial = false; setIndexing(s) })
    void window.api.inventory.status('*').then(s => { if (initial) setIndexing(s) })
    return () => { initial = false; off() }
  }, [])
  const [helpOpen, setHelpOpen] = useState(false)
  const [popup, pop] = useState<'projects' | 'edit' | 'new' | 'palette' | null>(null)
  const screen = state.screen
  const peerActive = peer && !['done','failed'].includes(peer.phase)
  useEffect(() => {
    const jump = (event: Event) => {
      const detail = (event as CustomEvent<{articleId:string; page?:number}>).detail
      const book = workspace.articles.find(a => a.id === detail?.articleId)
      if (!book) return
      const next = book.projects.includes(project.id) ? project.id : book.projects[0]
      if (next !== project.id) setProject(next)
      target(old => ({ ...detail, project: next, key:(old?.key ?? 0)+1 }))
      dispatch({t:'screen',screen:'notebook'})
    }
    window.addEventListener('studio:open-reader',jump)
    return () => window.removeEventListener('studio:open-reader',jump)
  },[workspace,dispatch,project.id,setProject])
  useEffect(() => window.api.peer.onStatus(event => setPeer(event)),[])
  useEffect(() => {
    if (screen === 'peer' && peer?.projectId === project.id && !peerActive) setPeer(undefined)
  },[screen,peer,peerActive,project.id])
  const label = navigation.find(n => n[0] === screen)?.[1] ?? 'Run progress'
  const running = Object.values(state.runs).find(r => !r.done)
  const providerReady = state.tools?.some(t => (t.id === 'claude' || t.id === 'codex') && t.state === 'ok')
  const go = (id: Screen): void => {
    if (id === 'library') setLibraryScope('all')
    if (insights.includes(id)) openAnalysis(id as ResearchMode, [])
    else dispatch({ t: 'screen', screen: id })
  }
  useLayoutEffect(() => {
    main.current?.scrollTo(0, 0)
    document.querySelector('#sidebar [aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
    setVisited(prev => prev[screen] ? prev : { ...prev, [screen]: true })
  }, [screen])
  useEffect(() => { localStorage.setItem('rail.collapsed', collapsed ? 'yes' : 'no') }, [collapsed])
  useEffect(() => {
    const keys = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || document.querySelector('dialog[open]')) return
      if (e.key.toLowerCase() === 'k') { e.preventDefault(); pop('palette') }
      if (e.code === 'Backslash') { e.preventDefault(); collapse(v => !v) }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  return (
    <div className={'shell desk' + (collapsed ? ' compact' : '')}>
      <aside className="rail" id="sidebar">
        <button className="brand" title="Paper Orchestrator" aria-label="Paper Orchestrator dashboard" onClick={() => go('dashboard')}>
          <span className="brand-mark"><BrandMark /></span>
          {!collapsed && <span>Paper Orchestrator</span>}
        </button>
        <nav aria-label="Main">
          {sections.map(([group, rows]) => <div key={group} role="group" aria-label={group} className="nav-section">
            {!collapsed && <div className="nav-caption">{group}</div>}
            {rows.map(([id, title, Icon]) => {
              const current = screen === id || (id === 'runs' && screen === 'run')
              return <button key={id} className={'navbtn' + (current ? ' on' : '')} aria-label={title}
                aria-current={current ? 'page' : undefined} title={collapsed ? title : undefined} onClick={() => go(id)}>
                <Icon size={17} aria-hidden />
                {!collapsed && <>{title}
                  {id === 'library' && !!articles.length && <span className="rail-total">{articles.length}</span>}
                  {id === 'setup' && state.tools && !providerReady && <span className="rail-status">!</span>}</>}
                {((id === 'runs' && running) || (id === 'inventory' && indexing?.running) || (id === 'peer' && peerActive && peer.projectId === project.id) || (job?.projectId === project.id && job.mode === id && inProgress(job))) &&
                  <i className="rail-live" aria-label="In progress"/>}
              </button>
            })}
          </div>)}
        </nav>
        <div className="rail-foot">
          <ThemeSwitch />
        </div>
      </aside>
      <div className="desk-content">
        <header className="desk-bar">
          <button className="desk-icon sidebar-switch" onClick={() => collapse(v => !v)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed} aria-controls="sidebar" title={(collapsed ? 'Expand' : 'Collapse') + ' sidebar (Ctrl + backslash)'}>
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
          <span className="desk-divider" />
          <button className="project-switch" title="Switch or edit projects" onClick={() => pop('projects')} disabled={loading || !!error}>
            <Folder size={16} /><span>{project.name}</span><ChevronDown size={14} />
          </button>
          <ChevronRight size={14} className="crumb-arrow" /><span className="crumb-title">{label}</span>
          <div className="desk-spacer" />
          {indexing?.running && screen !== 'inventory' && !peer && !job && <button className="live-switch"
            title="Open Research inventory to manage automatic indexing" onClick={() => go('inventory')}>
            <Database size={14}/>Indexing {indexing.completed}/{indexing.total}</button>}
          {peer && (screen !== 'peer' || peer.projectId !== project.id) &&
            <button className="live-switch" onClick={() => {
              if (project.id !== peer.projectId) setProject(peer.projectId)
              go('peer')
            }}><FileCheck2 size={15} />{peerActive ? 'Reviewing draft' : peer.phase === 'done' ? 'Draft review ready' : 'Review stopped'}</button>}
          {job && (job.mode !== screen || job.projectId !== project.id) &&
            <button className="live-switch analysis-switch" onClick={openJob} title={'Open ' + jobLabel}
              aria-label={'Open ' + jobLabel + (inProgress(job) ? ' progress' : ' result')}>
              {inProgress(job) ? <Activity size={14}/> : job.phase === 'ready' ? <Check size={14}/> : <CircleHelp size={14}/>}
              <span>{jobLabel} {job.phase === 'ready' ? 'ready' : job.phase === 'failed' ? 'stopped' : job.phase}</span>
            </button>}
          {running && <button className="live-switch" onClick={() => dispatch({ t: 'screen', screen: 'run', runId: running.runId })}>
            {running.paused ? <Pause size={13} /> : <Activity size={14} />}{running.paused ? 'Paused' : 'Run active'}</button>}
          <button className="desk-find" onClick={() => pop('palette')} aria-label="Find papers or tools" title="Find papers or tools">
            <Search size={15} /><span>Quick search</span><kbd>Ctrl K</kbd>
          </button>
          <button className="desk-icon" title="New project" aria-label="New project" disabled={loading || !!error} onClick={() => pop('new')}><Plus /></button>
        </header>
        <main className="main" ref={main}>
          {error && <div className="alert desk-error" role="alert">{error} <button className="link" onClick={() => void refresh()}>Retry</button></div>}
          {screen === 'dashboard' && <Dashboard key={project.id} edit={() => pop('edit')} />}
          {screen === 'home' && <Home />}
          {(visited.review || screen === 'review') && <div key={'review-' + project.id} hidden={screen !== 'review'}><ReviewScreen /></div>}
          {screen === 'help' && <HelpCenter onAsk={() => setHelpOpen(true)} />}
          {screen === 'library' && <Library />}
          {screen === 'references' && <References key={project.id} />}
          {(visited.notebook || visited.graph || screen === 'notebook' || screen === 'graph') && <div hidden={screen !== 'notebook' && screen !== 'graph'} key={'notes-'+project.id}>
            <Notebook articleId={reader?.project === project.id ? reader.articleId : undefined}
              initialTab={screen === 'graph' ? 'Knowledge graph' : undefined} readerKey={reader?.key}
              page={reader?.project === project.id ? reader.page : undefined} />
          </div>}
          {(visited.inventory || screen === 'inventory') && <div hidden={screen !== 'inventory'} key={'inventory-'+project.id}><Inventory /></div>}
          {(visited.peer || screen === 'peer') && <div hidden={screen !== 'peer'} key={'peer-'+project.id}><PeerReview /></div>}
          {(visited.writer || screen === 'writer') && <div hidden={screen !== 'writer'} key={'writer-'+project.id}><Writer /></div>}
          {(visited.copilot || screen === 'copilot') && <div hidden={screen !== 'copilot'} key={'copilot-'+project.id}><Copilot /></div>}
          {(visited.monitor || screen === 'monitor') && <div hidden={screen !== 'monitor'} key={'monitor-'+project.id}><Monitor /></div>}
          {insights.includes(screen) && loading && <div className="page" role="status">Loading papers…</div>}
          {insights.includes(screen) && !loading && <Insights key={project.id + '/' + screen} mode={screen as ResearchMode} />}
          {screen === 'setup' && <SetupScreen />}
          {(visited.new || screen === 'new') && <div key={'new-' + project.id} hidden={screen !== 'new'}><NewPaper /></div>}
          {screen === 'run' && <RunView />}
          {screen === 'runs' && <RunsScreen />}
          {screen === 'skills' && <SkillsScreen />}
          {screen === 'settings' && <SettingsScreen />}
        </main>
      </div>
      <HelpWidget open={helpOpen} onOpen={setHelpOpen} screen={label} />
      {(popup === 'projects' || popup === 'edit' || popup === 'new') && <Projects create={popup === 'new'} editor={popup === 'edit'} close={() => pop(null)} />}
      {popup === 'palette' && <Palette close={() => pop(null)} go={go} />}
    </div>
  )
}

export default function App(): JSX.Element {
  if (!hasApi()) return <div className="no-api">Open Paper Orchestrator in the desktop app.</div>
  return <StoreProvider><ResearchProvider><Shell /></ResearchProvider></StoreProvider>
}
