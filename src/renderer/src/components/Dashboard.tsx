import { EditableTitle, RunTitle } from './EditableTitle'
import { available, chooseProvider } from '../../../shared/providers'
import { useEffect, useState } from 'react'
import { Activity, ArrowRight, ArrowUpRight, BookOpenText, ChevronRight, CircleCheck, FileCheck2,
  FilePenLine, FileSearch, FolderOpen, LibraryBig, Lightbulb, LoaderCircle, MessagesSquare,
  NotebookPen, Pause, PencilLine, Play, Search, TableProperties } from 'lucide-react'
import type { RunSummary } from '../../../shared/ipc'
import { DEFAULT_PROJECT, type Counter, type ResearchMode } from '../../../shared/research'
import { canResumeReview, REVIEW_STAGES, useStore, type Screen } from '../store'
import ReviewCollection from './ReviewCollection'
import { useResearch, errorMessage } from '../research'

const stats = ['searches', 'screened', 'downloaded', 'analyzed', 'reused', 'excluded'] as Counter[]
const toolnames: Record<ResearchMode, string> = { matrix: 'Evidence matrix', verify: 'Citation check', chat: 'Ask papers', gaps: 'Gap finder' }
const format = (n: number): string => new Date(n).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export default function Dashboard({ edit }: { edit: () => void }): JSX.Element {
  const { state, dispatch } = useStore()
  const { project, articles, workspace, loading, setSearch, openAnalysis, setLibraryScope, update } = useResearch()
  const [runs, setRuns] = useState<RunSummary[]>([])
  const [error, fail] = useState('')
  const runKey = Object.values(state.runs).map(r => r.runId + (r.done ? 'done' : '')).join()
  useEffect(() => {
    let live = true
    void window.api.listRuns().then(data => { if (live) setRuns(data.filter(r => (r.projectId ?? DEFAULT_PROJECT) === project.id)) })
      .catch(() => fail('Could not load run history.'))
    return () => { live = false }
  }, [project.id, runKey])
  const active = Object.values(state.runs).find(r => !r.done && r.meta?.projectId === project.id)
  const stage = active?.meta?.kind === 'review' && REVIEW_STAGES.filter(s => active.stages[s.id].status === 'running').map(s => s.label).join(' and ')
  const results = workspace.results.filter(r => r.projectId === project.id)
  const count = articles.filter(a => a.access === 'Full text' && a.file).length
  const claims = workspace.claims.filter(c => runs.some(r => r.runId === c.runId))
  const analyses = results.length
  const finished = runs.filter(r => r.status === 'done')
  const go = (screen: Screen, runId?: string): void => {
    if (screen === 'library') { setSearch(''); setLibraryScope('all') }
    dispatch({ t: 'screen', screen, runId })
  }
  const open = (r: RunSummary): void => {
    const target = r.reviewPath || r.pdfPath || r.runDir
    void window.api.openPath(target).catch(() => fail('Could not open this output. Check the folder in Runs.'))
  }
  const ready = available(state.tools, chooseProvider(state.tools, state.settings?.provider))
  const intro = articles.length === 0 && !finished.length && !loading
  return <div className="page dashboard">
    <header className="dash-head">
      <div><h1>Dashboard</h1>
        <p>{loading ? 'Loading your library…' : intro ? 'Start your first review or bring your own papers.' :
          <>Your research activity and saved evidence in <EditableTitle label="project" value={project.name} limit={80}
            save={name=>update({type:'project',id:project.id,name,memory:project.memory})}/></>}</p>
      </div>
      <div><button className="btn" onClick={() => go('peer')}><FileCheck2 size={16} />Review my draft</button>
        <button className="btn" onClick={() => go('new')}><FilePenLine size={16} />New paper</button>
        <button className="btn primary" onClick={() => go('review')}><FileSearch size={16} />New review</button></div>
    </header>
    {error && <div role="alert" className="alert">{error}</div>}
    {active && <section className="dash-live card">
      <header><Activity size={18} /><b>{active.stopping ? 'Stopping…' : active.paused ? 'Paused' : stage || 'In progress'}</b><span><RunTitle id={active.runId} value={active.title}/></span>
        <button className="btn sm" disabled={active.stopping} onClick={() => void window.api.pauseRun(active.runId, !active.paused).catch(e => fail(errorMessage(e)))}>
          {active.paused ? <Play size={13} /> : <Pause size={13} />}{active.paused ? 'Resume' : 'Pause'}</button>
        <button className="btn sm primary" onClick={() => go('run', active.runId)}>View run <ArrowRight size={14} /></button>
      </header>
      <div>{stats.map(key => <div key={key}><b>{active.metrics?.[key] ?? 0}</b>{key}</div>)}</div>
      <ReviewCollection run={active} />
    </section>}
    {intro && <section className="card onboard">
      <BookOpenText size={28} /><div><h2>Set up your research workspace</h2><p>Create projects with the + above. Add articles to the library or search from a question.</p></div>
      <button className="btn" onClick={() => go('home')}>Getting started <ArrowRight size={15} /></button>
    </section>}
    <div className="dash-counts">
      {([
        [LibraryBig, 'Library papers', articles.length, () => go('library')],
        [FileCheck2, 'Full texts', count, () => { go('library'); setLibraryScope('full') }],
        [BookOpenText, 'Cited paragraphs', claims.length, () => openAnalysis('verify', [])],
        [CircleCheck, 'Completed runs', finished.length, () => go('runs')]
      ] as const).map(([Icon, name, n, action]) => <button className="card" key={name} onClick={action}>
        <span><Icon size={18}/></span><div><small>{name}</small><b className="num">{loading ? '—' : n.toLocaleString()}</b></div>
        <ArrowUpRight size={14} />
      </button>)}
    </div>
    <div className="dash-grid">
      <div>
        <section className="card dash-panel">
          <header><h2>Recently added</h2><button className="link" onClick={() => go('library')}>View library <ArrowRight size={14}/></button></header>
          {!articles.length && <div className="dash-empty">
            <LibraryBig size={26} /><p>{loading ? 'Indexing saved papers…' : 'Add PDFs from your computer or save papers from a review.'}</p>
            {!loading && <button className="btn" onClick={() => go('library')}>Open library</button>}
          </div>}
          {articles.slice().sort((a,b) => b.addedAt - a.addedAt).slice(0,4).map(a =>
            <button className="dash-entry" key={a.id} onClick={() => { go('library'); setSearch(a.title) }}>
              <span className="dash-doc"><BookOpenText size={17} /></span>
              <span><b title={a.title}>{a.displayTitle ?? a.title}</b><small>{[a.year, a.venue || (a.origin === 'local' ? 'Imported PDF' : 'Web source'), a.access].filter(Boolean).join(' · ')}</small></span>
              <ChevronRight size={15} />
            </button>)}
        </section>
        <section className="card dash-panel">
          <header><h2>Recent runs</h2><button className="link" onClick={() => go('runs')}>All runs <ArrowRight size={14}/></button></header>
          {!runs.length && <p className="dash-note">Your first research run will appear here.</p>}
          {runs.slice(0,3).map(r => <div className="dash-entry" key={r.runId}>
            <span className="dash-doc">{r.kind === 'review' ? <FileSearch size={17} /> : <FilePenLine size={17} />}</span>
            <span><RunTitle id={r.runId} value={r.title}/><small>{r.kind === 'review' ? 'Review' : 'Paper'} · {format(r.startedAt)} · {canResumeReview(r) ? 'Resume in Runs' : r.status === 'done' ? 'Completed' : r.status}</small></span>
            <button className="open-recent" title="Open run" aria-label={'Open run ' + r.title} onClick={() => r.status === 'running' ? go('run', r.runId) : canResumeReview(r) ? go('runs') : open(r)}>
            {r.status === 'running' ? <Activity size={15} /> : canResumeReview(r) ? <ChevronRight size={15} /> : <FolderOpen size={15}/>}</button>
          </div>)}
        </section>
      </div>
      <div>
        <section className="card dash-panel">
          <header><h2>Project notes</h2><button className="desk-icon" aria-label="Edit project notes" onClick={edit}><PencilLine /></button></header>
          {project.memory ? <p className="dash-note memory">{project.memory}</p> : <div className="dash-note">
            <p>Save your research question, scope and decisions for future analyses.</p>
            <button className="link" onClick={edit}><NotebookPen size={15} />Add notes</button></div>}
        </section>
        <section className="card dash-panel">
          <header><h2>Research tools</h2></header>
          {([['matrix', TableProperties], ['gaps', Lightbulb], ['verify', Search], ['chat', MessagesSquare]] as const).map(([mode, Icon]) =>
            <button key={mode} className="dash-entry dash-tool" onClick={() => openAnalysis(mode, [])}><Icon size={17}/><b>{toolnames[mode]}</b><ChevronRight size={14}/></button>)}
          {analyses > 0 && <small className="dash-summary">{analyses} saved {analyses === 1 ? 'analysis' : 'analyses'} in this project</small>}
        </section>
        {!ready && <button className="card connection" onClick={() => go('setup')}>
          {!state.tools ? <LoaderCircle size={17}/> : <i className={ready ? 'ready' : ''} />}
          <span>{!state.tools ? 'Checking setup…' : 'Connect an AI provider'}</span>
          <ChevronRight size={14}/></button>}
      </div>
    </div>
    {!intro && <button className="link getting-started" onClick={() => go('home')}><BookOpenText size={14} />Getting started</button>}
  </div>
}
