import { useEffect, useRef, useState } from 'react'
import { Check, Download, FileText, FileUp, Globe2, History, Plus, Trash2, Users } from 'lucide-react'
import type { ProviderId } from '../../../shared/ipc'
import { panel, type Draft, type PeerApi, type PeerReport, type PeerStatus, type Reviewer } from '../../../shared/peer'
import { available, chooseProvider, PROVIDERS, providerStatus } from '../../../shared/providers'
import { errorMessage, useResearch } from '../research'
import { EditableTitle } from './EditableTitle'
import { useStore } from '../store'
import { Switch, WorkingDots } from './ui'
import { pasteLimit, pastedDraft, suggestions, validSearch } from './peer-model'
import PeerReportView from './PeerReportView'
import './peer.css'

type HistoryRows = Awaited<ReturnType<PeerApi['list']>>
const phases = [['search', 'Find prior work'], ['reading', 'Read sources'], ['panel', 'Review draft']] as const
const date = (time: number): string => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const extent = (draft: Draft): string => {
  const count = draft.pages.length
  return count + (draft.pages[0]?.label.startsWith('Page ') ? ' page' : ' section') + (count === 1 ? '' : 's')
}

function ReviewProgress({ status, stopping, cancel }: { status?: PeerStatus; stopping: boolean; cancel: () => void }): JSX.Element {
  const current = phases.findIndex(p => p[0] === status?.phase)
  return <section className="card pr-progress">
    <div className="pr-row"><h2>Review in progress</h2>
      <button className="btn stop sm" disabled={stopping} onClick={cancel}>{stopping ? 'Cancelling…' : 'Cancel review'}</button>
    </div>
    <p role="status">{status?.message || 'Preparing the manuscript…'}</p>
    <div className="pr-phases">
      {phases.map(([id, name], i) => <div key={id} className={i === current ? 'current' : ''}>
        {i < current ? <Check size={16} /> : i === current ? <WorkingDots /> : <span>{i + 1}</span>}{name}
      </div>)}
    </div>
    {panel.map(p => <div className="pr-progress-line" key={p.id}>
      <strong>{p.name}</strong><span>{p.focus}</span>
      <b>{status?.completed.includes(p.id) ? 'Finished' : status?.phase === 'panel' ? 'Reviewing…' : 'Waiting'}</b>
    </div>)}
  </section>
}

export default function PeerReview(): JSX.Element {
  const { project } = useResearch()
  const { state, dispatch } = useStore()
  const projectId = project.id
  const [history, setHistory] = useState<HistoryRows>([])
  const [report, setReport] = useState<PeerReport>()
  const [status, setStatus] = useState<PeerStatus>()
  const [draft, setDraft] = useState<Draft>()
  const [paste, setPaste] = useState(false)
  const [text, setText] = useState('')
  const [focus, setFocus] = useState('')
  const [providers, setProviders] = useState<Partial<Record<Reviewer, ProviderId>>>({})
  const [fileSearch, setFileSearch] = useState({ web: false, terms: ['', '', ''] })
  const [pasteSearch, setPasteSearch] = useState({ web: false, terms: ['', '', ''] })
  const { web, terms } = paste ? pasteSearch : fileSearch
  const setSearch = paste ? setPasteSearch : setFileSearch
  const searchSection = useRef<HTMLElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [operation, setOperation] = useState('')
  const [starting, setStarting] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const localRun = useRef(false)
  const active = starting || (!!status && !['done', 'failed'].includes(status.phase))
  const blocked = active || !!operation
  const reviewers = Object.fromEntries(panel.map(p => [p.id, providers[p.id] ?? chooseProvider(state.tools, 'chatgpt')])) as Record<Reviewer, ProviderId>
  const ready = panel.every(p => available(state.tools, reviewers[p.id]))
  const queries = web ? [...new Set(terms.map(t => t.trim()).filter(Boolean))] : []
  const valid = !web || (queries.length > 0 && queries.every(validSearch))
  const filled = paste ? text.trim().length >= 80 : !!draft?.pages.some(p => p.text.trim())

  useEffect(() => {
    if (root.current?.getClientRects().length) root.current.closest('main')?.scrollTo(0, 0)
  }, [report, active])

  useEffect(() => {
    let live = true
    let received = false
    const fail = (e: unknown): void => { if (live) setError(errorMessage(e)) }
    const refresh = (): void => {
      void window.api.peer.list(projectId).then(rows => { if (live) setHistory(rows) }).catch(fail)
    }
    const update = (event: PeerStatus): void => {
      if (!live || event.projectId !== projectId) return
      received = true
      setStatus(event)
      if (event.phase === 'failed') { setStopping(false); setError(event.message) }
      if (event.phase === 'done') {
        setStopping(false)
        refresh()
        if (!localRun.current && event.reportId) {
          void window.api.peer.open(projectId, event.reportId).then(r => { if (live) setReport(r) }).catch(fail)
        }
      }
    }
    refresh()
    const off = window.api.peer.onStatus(update)
    void window.api.peer.status(projectId).then(event => { if (event && !received) update(event) }).catch(fail)
    return () => { live = false; off() }
  }, [projectId])

  const perform = async (name: string, action: () => Promise<void>): Promise<void> => {
    if (blocked) return
    setOperation(name); setError(''); setNotice('')
    try { await action() }
    catch (e) { setError(errorMessage(e)) }
    finally { setOperation('') }
  }
  const pick = (): void => {
    void perform('pick', async () => {
      const document = await window.api.peer.pick()
      if (document) {
        const suggested = suggestions(document.terms)
        setFileSearch({ web: suggested.length > 0 && (!draft || fileSearch.web), terms: [...suggested, '', '', ''].slice(0, 3) })
        setDraft(document)
      }
    })
  }
  const start = async (): Promise<void> => {
    if (blocked || !valid || !ready || !filled || localRun.current) return
    const manuscript = paste ? pastedDraft(text) : draft
    if (!manuscript) return
    localRun.current = true
    setStarting(true); setStopping(false); setError(''); setStatus(undefined); setNotice('')
    try {
      const result = await window.api.peer.start({ projectId, draft: manuscript, reviewers, focus: focus.trim(), queries })
      setReport(result)
      setHistory(prev => [{ id: result.id, name: result.draft.name, createdAt: result.createdAt }, ...prev.filter(r => r.id !== result.id)])
    } catch (e) { setError(errorMessage(e)) }
    finally { localRun.current = false; setStarting(false); setStatus(undefined); setStopping(false) }
  }
  const cancel = (): void => {
    setStopping(true)
    void window.api.peer.cancel(projectId).catch(e => { setError(errorMessage(e)); setStopping(false) })
  }
  const remove = (): void => {
    if (!report || !window.confirm('Delete this review and its saved draft excerpts? The original file will stay on disk.')) return
    void perform('remove', async () => {
      await window.api.peer.remove(projectId, report.id)
      setHistory(prev => prev.filter(item => item.id !== report.id))
      setReport(undefined)
    })
  }
  const open = (id: string): void => {
    void perform('open', async () => setReport(id ? await window.api.peer.open(projectId, id) : undefined))
  }

  return <div ref={root} className="page pr">
    <header className="pr-head">
      <div><h1>Review my draft</h1><p>Check the contribution, methods and evidence with three independent AI reviewers.</p></div>
      <div className="pr-row">
        {history.length > 0 && <label className="pr-history"><History size={15} />
          <select className="input" aria-label="Review history" value={report?.id ?? ''} disabled={blocked} onChange={e => open(e.target.value)}>
            <option value="">{report ? 'Return to setup' : 'Past reviews (' + history.length + ')'}</option>
            {history.map(row => <option value={row.id} key={row.id}>{row.name} · {date(row.createdAt)}</option>)}
          </select>
        </label>}
        {report && !active && <button className="btn" disabled={blocked} onClick={() => open('')}><Plus size={15} />New review</button>}
      </div>
    </header>
    {error && <p role="alert" className="alert">{error}</p>}
    {notice && <p role="status" className="notice">{notice}</p>}
    {active ? <ReviewProgress status={status} cancel={cancel} stopping={stopping} /> :
      report ? <>
        <div className="pr-report-head">
          <div><h2><EditableTitle key={report.id} label="draft review" value={report.displayTitle ?? report.draft.name}
            save={async value=>{
              const displayTitle=await window.api.peer.rename(projectId,report.id,value)
              setReport(current=>current?.id===report.id ? {...current,displayTitle}:current)
              setHistory(rows=>rows.map(row=>row.id===report.id ? {...row,name:displayTitle}:row))
            }}/></h2><p>{date(report.createdAt)} · {extent(report.draft)}</p></div>
          <button className="btn sm" disabled={blocked} onClick={() => void perform('export', async () => {
            const path = await window.api.peer.exportReport(projectId, report.id)
            if (path) setNotice('Markdown saved to ' + path)
          })}><Download size={14} />{operation === 'export' ? 'Exporting…' : 'Export Markdown'}</button>
          <button className="desk-icon" disabled={blocked} aria-label="Delete review" title="Delete review" onClick={remove}><Trash2 /></button>
        </div>
        <PeerReportView key={report.id} report={report} />
      </> :
      <div className="pr-setup">
        <div className="pr-stack">
          <section className="card pr-section">
            <header className="pr-row"><h2>Manuscript</h2>
              <button className="link" disabled={blocked} onClick={() => setPaste(!paste)}>
                {paste ? 'Use a file' : 'Paste text'}
              </button>
            </header>
            {paste ? <>
              <textarea className="input pr-paste" aria-label="Draft text" value={text} maxLength={pasteLimit}
                onChange={e => setText(e.target.value)} placeholder="Paste the manuscript or the section you want reviewed." />
              <p className="pr-fine num">{text.length.toLocaleString()} of {pasteLimit.toLocaleString()} characters · Minimum 80</p>
            </> : draft ? <>
              <div className="pr-file">
                <FileText size={21} />
                <div><strong>{draft.name}</strong><p>{extent(draft)} · {draft.pages.reduce((n, p) => n + p.text.length, 0).toLocaleString()} characters</p></div>
                <button className="btn sm" disabled={blocked} onClick={pick}>Replace</button>
              </div>
              {draft.truncated && <p className="pr-warn">This draft exceeds the reading limit. Reviewers will see only the extracted portion.</p>}
              <details><summary>Preview extracted text</summary>
                <div className="pr-preview">{draft.pages.map(p => <div key={p.number}><b>{p.label}</b><p>{p.text}</p></div>)}</div>
              </details>
            </> : <button className="pr-upload" disabled={blocked} onClick={pick}>
              <FileUp size={26} /><strong>{operation === 'pick' ? 'Reading draft…' : 'Choose draft'}</strong>
              <span>PDF, Word (.docx), LaTeX, Markdown or plain text</span>
            </button>}
            <label className="pr-field">Review focus (optional)
              <textarea className="input" maxLength={5000} value={focus} onChange={e => setFocus(e.target.value)}
                placeholder="Which contribution or method should reviewers scrutinize?" />
            </label>
          </section>
          <section className="card pr-section" ref={searchSection}>
            <header className="pr-row"><Globe2 size={17} /><h2>Prior work</h2>
              <Switch label="Search public indexes" checked={web} onChange={on => setSearch({ web: on, terms })} />
            </header>
            {web ? <>
              <p>Only these search terms go to public indexes when you run the review. Edit or remove confidential details first.</p>
              {terms.map((term, i) => <input className="input" type="text" key={i} maxLength={120} aria-label={'Search query ' + (i + 1)}
                aria-invalid={!!term.trim() && !validSearch(term)} value={term} placeholder={i ? 'Optional query' : 'Enter a search query'}
                onChange={e => setSearch({ web, terms: terms.map((v, j) => i === j ? e.target.value : v) })} />)}
              <p className={valid ? 'pr-fine' : 'pr-warn'}>Use one to three queries, each up to 12 words and 120 characters. Leave out links, paths and addresses.</p>
            </> : <p>Compare only with papers in {project.name}. A project-only search can miss relevant work elsewhere.</p>}
          </section>
        </div>
        <section className="card pr-section pr-panel">
          <header className="pr-row"><Users size={17} /><h2>Independent reviewers</h2></header>
          <p>Each reviewer works in a separate call without seeing the others’ answers. Calls run in parallel and may use the same provider and model.</p>
          {panel.map((p, i) => <div className="pr-reviewer" key={p.id}>
            <span>{i + 1}</span>
            <label htmlFor={'pr-' + p.id}><strong>{p.name}</strong><small>{p.focus}</small></label>
            <select className="input" id={'pr-' + p.id} value={reviewers[p.id]} onChange={e => setProviders({ ...providers, [p.id]: e.target.value as ProviderId })}>
              {PROVIDERS.map(provider => <option key={provider.id} value={provider.id} disabled={!available(state.tools, provider.id)}
                title={providerStatus(state.tools, provider.id)}>{provider.name}</option>)}
            </select>
          </div>)}
          {!ready && <p className="pr-warn">{state.tools ? <>Choose a connected provider for each reviewer. <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>Open Setup</button></> : 'Checking provider connections…'}</p>}
          <p className="pr-fine">Each selected AI provider receives the extracted draft text, your focus and relevant source passages. Only submit material you may share. The app saves the draft text and report locally in this project.</p>
          {web && <button className="link" onClick={() => searchSection.current?.scrollIntoView({ block: 'center' })}>
            {valid ? 'Check ' + queries.length + ' public ' + (queries.length === 1 ? 'query' : 'queries') + ' before sending' : 'Check your public search terms'}
          </button>}
          <button className="btn primary" disabled={!filled || blocked || !ready || !valid} onClick={() => void start()}>Run reviewers</button>
          <p className="pr-fine">Reviews can flag similar work. No search can prove novelty.</p>
        </section>
      </div>}
  </div>
}
