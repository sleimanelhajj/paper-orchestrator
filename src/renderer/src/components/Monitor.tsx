import { useEffect, useState } from 'react'
import { ArrowDown, Bell, Check, Download, ExternalLink, FilePlus2, Filter, RefreshCw, X } from 'lucide-react'
import type { RunSummary } from '../../../shared/ipc'
import { DEFAULT_PROJECT, type Article } from '../../../shared/research'
import type { Frequency, MonitorAction, MonitorView, ReviewBase, ScreeningRow, Verdict } from '../../../shared/monitor'
import { available, chooseProvider } from '../../../shared/providers'
import { errorMessage, useResearch } from '../research'
import { useStore } from '../store'
import './monitor.css'

type Tab = 'screen' | 'updates' | 'alerts'
interface Props {
  data: MonitorView
  act: (action: MonitorAction) => Promise<boolean>
  busy: boolean
  fail: (error: string) => void
}
const verdicts: Record<Verdict, string> = {
  pending: 'Title & abstract', eligible: 'Full-text assessment', included: 'Included', excluded: 'Excluded at screening',
  unavailable: 'Not retrieved', rejected: 'Excluded at assessment'
}
const date = (time: number): string => new Date(time).toLocaleDateString(undefined, { dateStyle: 'medium' })

export default function Monitor(): JSX.Element {
  const { project } = useResearch()
  return <ProjectReviews key={project.id}/>
}

function ProjectReviews(): JSX.Element {
  const { project, articles, refresh } = useResearch()
  const [tab, select] = useState<Tab>('screen')
  const [data, set] = useState<MonitorView>()
  const [busy, block] = useState(false)
  const [error, fail] = useState('')
  const api = window.api.monitor
  useEffect(() => {
    let live = true
    const load = (): void => {
      void api.get(project.id).then(next => { if (live) set(next) }).catch(e => { if (live) fail(errorMessage(e)) })
    }
    load()
    const off = api.onChange(id => { if (id === project.id) load() })
    return () => { live = false; off() }
  }, [project.id, articles, api])
  async function act(action: MonitorAction): Promise<boolean> {
    fail('')
    block(true)
    try {
      const next = await api.act(project.id, action)
      set(next)
      if (action.type === 'save') await refresh()
      return true
    } catch (e) { fail(errorMessage(e)); return false }
    finally { block(false) }
  }
  const incoming = data?.alerts.reduce((n, a) => n + a.matches.length, 0) ?? 0
  const props = data && { data, act, busy, fail }
  return <div className="page monitor">
    <header className="page-head"><div><h1>Review manager</h1>
      <p className="lead">Screen the library, extend a completed review or track publications in {project.name}.</p>
    </div></header>
    <nav className="mon-nav" aria-label="Review tools">
      {([['screen', 'Systematic review', Filter], ['updates', 'Living reviews', FilePlus2], ['alerts', 'Research alerts', Bell]] as const)
        .map(([value, label, Icon]) => <button key={value} aria-pressed={tab === value} disabled={busy}
          onClick={() => { select(value); fail('') }}><Icon size={16}/>{label}{value === 'alerts' && incoming > 0 && <b>{incoming}</b>}</button>)}
    </nav>
    {error && <div role="alert" className="alert">{error}</div>}
    {!props ? !error && <p>Loading saved reviews…</p> : tab === 'screen' ? <Screening {...props}/> :
      tab === 'alerts' ? <Alerts {...props}/> : <Living {...props} set={set} block={block}/>}
  </div>
}

function Screening({ data, act, busy, fail }: Props): JSX.Element {
  const { articles, project } = useResearch()
  const { dispatch } = useStore()
  const [include, setInclude] = useState(data.protocol.include)
  const [exclude, setExclude] = useState(data.protocol.exclude)
  const [filter, choose] = useState<string>('pending')
  const [query, search] = useState('')
  const [folder, saved] = useState('')
  const [limit, more] = useState(25)
  const papers = new Map(articles.map(a => [a.id, a]))
  const filtered = data.rows.filter(r => {
    const valid = filter === 'all' || (r.duplicateOf ? filter === 'duplicates' : filter === r.verdict)
    return valid && papers.get(r.id)?.title.toLowerCase().includes(query.trim().toLowerCase())
  })
  const f = data.flow
  const changed = include !== data.protocol.include || exclude !== data.protocol.exclude
  const exportFiles = async (): Promise<void> => {
    try { saved(await window.api.monitor.exportFlow(project.id) || '') }
    catch (e) { fail(errorMessage(e)) }
  }
  return <div className="mon-layout">
    <div className="mon-stack">
      <section className="card mon-panel">
        <div className="mon-line"><h2>Screening criteria</h2><span>All project papers</span></div>
        <div className="mon-pair">
          <label>Include<textarea className="input" placeholder="Population, study design, outcomes…" maxLength={3000}
            value={include} onChange={e => setInclude(e.target.value)}/></label>
          <label>Exclude<textarea className="input" placeholder="Ineligible designs, language limits…" maxLength={3000}
            value={exclude} onChange={e => setExclude(e.target.value)}/></label>
        </div>
        <div className="mon-line">
          <span>{changed ? 'Changes keep existing decisions.' : include ? 'Criteria saved for this project.' : 'Save both criteria to start screening.'}</span>
          <button className="btn sm primary" disabled={!include.trim() || !exclude.trim() || !changed || busy}
            onClick={() => void act({ type: 'protocol', include, exclude })}>Save criteria</button>
        </div>
      </section>
      <section className="card mon-panel">
        <div className="mon-line"><h2>Screening queue</h2><span>{filtered.length} records</span></div>
        <div className="mon-pair">
          <select className="input" aria-label="Screening stage" value={filter} onChange={e => { choose(e.target.value); more(25) }}>
            {Object.entries(verdicts).map(([k, v]) => <option key={k} value={k}>{v} ({f[k as Verdict]})</option>)}
            <option value="duplicates">Duplicates ({f.duplicates})</option><option value="all">All records ({f.identified})</option>
          </select>
          <input type="search" value={query} aria-label="Filter papers" className="input" placeholder="Find a title" onChange={e => search(e.target.value)}/>
        </div>
        {!articles.length ? <p>Add papers to this project in the <button className="link" onClick={() => dispatch({ t:'screen', screen:'library' })}>library</button>.</p> :
          !filtered.length && <p>No papers in this selection. Choose another screening stage or clear the title filter.</p>}
        {filtered.slice(0, limit).map(r => <RecordRow key={r.id + r.at} row={r} paper={papers.get(r.id)!}
          duplicate={r.duplicateOf && papers.get(r.duplicateOf)?.title} disabled={busy || changed || !data.protocol.include} act={act} fail={fail}/>)}
        {filtered.length > limit && <button className="btn" onClick={() => more(limit + 25)}>Show more</button>}
      </section>
    </div>
    <aside className="card mon-panel mon-flow">
      <h2>PRISMA-style flow</h2><p>Counts cover project records. Multiple reports can describe one study.</p>
      {([['Identified', f.identified, 'Duplicate records', f.duplicates], ['Unique', f.identified - f.duplicates, 'Pending', f.pending],
        ['Screened', f.screened, 'Excluded', f.excluded], ['Sought', f.sought, 'Not retrieved', f.unavailable],
        ['Remaining', f.sought - f.unavailable, 'Pending', f.eligible], ['Assessed', f.assessed, 'Excluded', f.rejected],
        ['Included', f.included]] as const).map(([title, n, out, removed]) => <div key={title} className="mon-step">
          <div><strong>{n}</strong>{title}</div>{out && <><span>→ {removed} {out}</span><ArrowDown size={14}/></>}
        </div>)}
      <button className="btn" onClick={() => void exportFiles()} disabled={!articles.length || busy}><Download size={15}/>Export screening</button>
      <p>SVG diagram, decision CSV and JSON history. Duplicates match by DOI or normalized title and year.</p>
      {folder && <button className="link" onClick={() => void window.api.openPath(folder).catch(e => fail(errorMessage(e)))}>Open export folder</button>}
    </aside>
  </div>
}

function RecordRow({ row, paper, duplicate, disabled, act, fail }: {
  row: ScreeningRow; paper: Article; duplicate?: string; disabled: boolean; act: Props['act']; fail: Props['fail']
}): JSX.Element {
  const [reason, change] = useState(row.reason)
  const decide = (verdict: Verdict): void => { void act({ type: 'decide', id: row.id, verdict, reason: verdict === 'pending' ? '' : reason }) }
  return <article className="mon-record">
    <div className="mon-line"><span>{[paper.year, paper.venue, paper.access].filter(Boolean).join(' · ')}</span>
      <b>{row.duplicateOf ? 'Duplicate' : verdicts[row.verdict]}</b></div>
    <h3>{paper.title}</h3><p>{[paper.authors.slice(0, 4).join(', '), paper.doi].filter(Boolean).join(' · ')}</p>
    {paper.abstract && <details><summary>Abstract</summary><p>{paper.abstract}</p></details>}
    {row.duplicateOf ? <p>{row.match} matches {duplicate}</p> : <>
      {paper.file && <button className="link" onClick={() => void window.api.openPath(paper.file!).catch(e => fail(errorMessage(e)))}>Open full text <ExternalLink size={13}/></button>}
      <input className="input" aria-label="Decision reason" placeholder="Reason required for exclusions" maxLength={1000} value={reason}
        onChange={e => change(e.target.value)} disabled={disabled}/>
      <div className="mon-line mon-actions">
        {row.verdict === 'pending' ? <>
          <button className="btn sm primary" disabled={disabled} onClick={() => decide('eligible')}>Advance to full text</button>
          <button className="btn sm" disabled={disabled || !reason.trim()} onClick={() => decide('excluded')}>Exclude</button>
        </> : <>
          {row.verdict === 'eligible' && <>
            <button className="btn sm primary" disabled={disabled} onClick={() => decide('included')}>Include</button>
            <button className="btn sm" disabled={disabled || !reason.trim()} onClick={() => decide('rejected')}>Exclude</button>
            <button className="btn sm" disabled={disabled || !reason.trim()} onClick={() => decide('unavailable')}>Not retrieved</button>
          </>}
          <button className="link" disabled={disabled} onClick={() => decide('pending')}>Reopen</button>
          <span>{date(row.at)}</span>
        </>}
      </div>
    </>}
  </article>
}

function Schedule({ value, update, disabled }: {value: Frequency; update: (f: Frequency) => void; disabled: boolean}): JSX.Element {
  return <select aria-label="Search schedule" className="input" value={value} disabled={disabled} onChange={e => update(e.target.value as Frequency)}>
    <option value="manual">Manual only</option><option value="daily">Daily</option><option value="weekly">Weekly</option>
  </select>
}

function Alerts({ data, act, busy }: Props): JSX.Element {
  const [query, change] = useState('')
  const [frequency, schedule] = useState<Frequency>('manual')
  const [remove, confirm] = useState('')
  return <div className="mon-stack">
    <section className="card mon-panel">
      <h2>Track a topic</h2>
      <p>Checks send these public keywords to OpenAlex. Each check returns up to 25 publications, starting with the last 90 days. Daily and weekly searches run while the app is open and catch up on launch.</p>
      <form className="mon-query" onSubmit={e => {
        e.preventDefault()
        void act({ type: 'alert', query, frequency }).then(ok => { if (ok) { change(''); schedule('manual') } })
      }}>
        <input className="input" aria-label="Public search keywords" placeholder="Public keywords, without personal details" value={query} maxLength={220} onChange={e => change(e.target.value)}/>
        <Schedule value={frequency} update={schedule} disabled={busy}/>
        <button className="btn primary" disabled={busy || !query.trim()}><Bell size={15}/>Save search</button>
      </form>
    </section>
    {!data.alerts.length && <p>Save a search to check manually or receive scheduled desktop notifications.</p>}
    {data.alerts.map(a => <section key={a.id} className="card mon-panel">
      <div className="mon-line"><div><h2>{a.query}</h2><p>{a.matches.length} new · {a.checked ? 'Checked ' + new Date(a.checked).toLocaleString() : 'No checks yet'}</p></div>
        <div className="mon-line"><Schedule disabled={busy} value={a.frequency} update={f => void act({ type: 'frequency', id: a.id, frequency: f })}/>
          <button className="btn sm" disabled={busy} onClick={() => void act({ type: 'check', id: a.id })}><RefreshCw size={14}/>Check now</button>
          {remove !== a.id ? <button aria-label="Remove search" className="btn sm" disabled={busy} onClick={() => confirm(a.id)}><X size={14}/></button> :
            <><button className="btn sm" disabled={busy} onClick={() => void act({ type: 'remove', id: a.id })}>Delete search and results</button>
              <button className="link" onClick={() => confirm('')}>Keep</button></>}
        </div>
      </div>
      {a.error && <p role="alert">{a.error}</p>}
      {a.matches.map(r => <article className="mon-record" key={r.id}>
        <span>{[r.publicationDate || r.year, r.venue, r.doi].filter(Boolean).join(' · ')}</span><h3>{r.title}</h3>
        {r.abstract && <details><summary>Abstract</summary><p>{r.abstract}</p></details>}
        <div className="mon-line mon-actions">
          <button className="btn sm primary" disabled={busy} onClick={() => void act({ type: 'save', id: a.id, match: r.id })}><Check size={14}/>Add to project</button>
          <button className="link" disabled={busy} onClick={() => void act({ type: 'dismiss', id: a.id, match: r.id })}>Dismiss</button>
        </div>
      </article>)}
    </section>)}
    {busy && <p role="status">Updating saved searches…</p>}
  </div>
}

function Living({ data, busy, fail, set, block }: Props & { set: (v: MonitorView) => void; block: (v: boolean) => void }): JSX.Element {
  const { project, articles } = useResearch()
  const { state } = useStore()
  const [runs, history] = useState<RunSummary[]>([])
  const [runId, select] = useState('')
  const [base, inspect] = useState<ReviewBase>()
  const [chosen, check] = useState<string[]>([])
  const [scope, filter] = useState('all')
  const [query, search] = useState('')
  const provider = chooseProvider(state.tools, state.settings?.provider)
  const connected = available(state.tools, provider)
  useEffect(() => {
    void window.api.listRuns().then(all => history(all.filter(r => r.kind === 'review' && r.status === 'done' &&
      (r.projectId ?? DEFAULT_PROJECT) === project.id))).catch(e => fail(errorMessage(e)))
  }, [project.id, fail])
  useEffect(() => {
    let live = true
    inspect(undefined)
    check([])
    if (runId) void window.api.monitor.inspect(project.id, runId).then(view => { if (live) inspect(view) })
      .catch(e => { if (live) fail(errorMessage(e)) })
    return () => { live = false }
  }, [runId, project.id, data.revisions.length, fail])
  const revise = async (): Promise<void> => {
    block(true)
    fail('')
    try { set(await window.api.monitor.revise(project.id, runId, chosen, provider)) }
    catch (e) { fail(errorMessage(e)) }
    finally { block(false) }
  }
  const candidates = (base?.candidates ?? []).map(id => articles.find(a => a.id === id)).filter((a): a is Article => !!a)
  const matches = candidates.filter(a => a.title.toLowerCase().includes(query.toLowerCase()) && (scope === 'all' ||
    (scope === 'included' ? data.rows.some(r => r.id === a.id && !r.duplicateOf && r.verdict === 'included') :
    (a.year ?? 0) > Number(base?.cutoff.slice(0, 4)))))
  return <div className="mon-stack">
    <section className="card mon-panel">
      <h2>Extend a review</h2>
      <p>Choose an earlier review and add papers from this project. Each update preserves the original findings and citation numbers, then adds a cited comparison in a new folder.</p>
      <select className="input" aria-label="Completed review" disabled={busy} value={runId} onChange={e => { fail(''); select(e.target.value) }}>
        <option value="">{runs.length ? 'Choose a completed review' : 'No completed reviews in this project'}</option>
        {runs.map(r => <option value={r.runId} key={r.runId}>{date(r.startedAt)} · {r.title}</option>)}
      </select>
      {base && <p>Original cutoff {base.cutoff} · {base.count} existing papers · {base.revision} updates</p>}
    </section>
    {data.revisions.filter(v => v.runId === runId).reverse().map(v => <div className="card mon-panel" key={v.at}>
      <div className="mon-line"><h3>{date(v.at)} · {v.added.length} added · {v.count} total</h3>
        <button className="btn sm" onClick={() => void window.api.openPath(v.folder).catch(e => fail(errorMessage(e)))}>Open update <ExternalLink size={14}/></button></div>
    </div>)}
    {base && <section className="card mon-panel">
      <div className="mon-line"><h2>New to this review</h2><span>{chosen.length} of 12 selected</span></div>
      <div className="mon-pair">
        <select aria-label="Paper scope" className="input" value={scope} onChange={e => filter(e.target.value)}>
          <option value="all">All additional project papers</option>
          <option value="later">Published after {base.cutoff.slice(0, 4)}</option><option value="included">Included after screening</option>
        </select>
        <input className="input" type="search" aria-label="Find a paper" placeholder="Filter by title" value={query} onChange={e => search(e.target.value)}/>
      </div>
      <div className="mon-choose">
        {matches.map(a => <label key={a.id}><input type="checkbox" checked={chosen.includes(a.id)}
          disabled={busy || (!chosen.includes(a.id) && chosen.length >= 12)}
          onChange={e => check(e.target.checked ? [...chosen, a.id] : chosen.filter(id => id !== a.id))}/>
          <div>{a.title}<p>{[a.year, a.venue, a.access].filter(Boolean).join(' · ')}</p></div>
        </label>)}
        {!matches.length && <p>No additional papers in this selection. Add publications from Research alerts or your library.</p>}
      </div>
      <p>Uses saved notes, excerpts and abstracts. The review and selected evidence go to {provider === 'claude' ? 'Claude' : 'ChatGPT'}. Check all findings against the original papers.</p>
      <div className="mon-line">
        {!connected && <p>Connect an AI provider in Setup to write an update.</p>}
        <button className="btn primary" disabled={busy || !connected || !chosen.length} onClick={() => void revise()}><FilePlus2 size={16}/>{busy ? 'Writing update…' : 'Write update'}</button>
        {busy && <button className="btn" onClick={() => void window.api.monitor.cancel()}>Stop</button>}
      </div>
    </section>}
  </div>
}
