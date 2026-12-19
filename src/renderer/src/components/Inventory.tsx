import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Check, ChevronDown, Download, Files, ListFilter, Network, Search, Square, X } from 'lucide-react'
import { inventoryKinds, type InventoryItem, type InventoryKind, type InventoryStatus, type PaperInventory } from '../../../shared/inventory'
import type { Article } from '../../../shared/research'
import type { ProviderId } from '../../../shared/ipc'
import { available, chooseProvider, providerStatus, PROVIDERS } from '../../../shared/providers'
import { errorMessage, useResearch } from '../research'
import { openReader } from '../reader-link'
import { useStore } from '../store'
import { filterInventory, groupInventory, inventoryPage, inventoryRecords, type InventoryGroup } from './inventory-model'
import './inventory.css'

const coverage = { full: 'Full text', partial: 'Partial text', abstract: 'Abstract only', unavailable: 'Unavailable' }
const roles = { introduced: 'Introduced', used: 'Used', trained: 'Trained', tested: 'Tested', baseline: 'Baseline' }
const kinds = Object.keys(inventoryKinds) as InventoryKind[]
const papersLabel = (n: number): string => n + (n === 1 ? ' paper' : ' papers')

function ChoosePapers({ articles, selected, records, close, apply }: {
  articles: Article[]
  selected: Article[]
  records: Map<string, PaperInventory>
  close(): void
  apply(ids: string[]): void
}): JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null)
  const [marked, mark] = useState(() => new Set(selected.map(a => a.id)))
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState('all')
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const matches = articles.filter(a => {
    const r = records.get(a.id)
    if (scope === 'missing' && r && r.status !== 'unavailable') return false
    if (scope === 'full' && a.access !== 'Full text') return false
    if (scope === 'selected' && !marked.has(a.id)) return false
    const text = [a.title, a.doi, a.year, ...a.authors].join(' ').toLowerCase()
    return search.toLowerCase().trim().split(/\s+/).every(q => text.includes(q))
  })
  const toggle = (rows: Article[], on: boolean): void => {
    const next = new Set(marked)
    rows.forEach(a => on ? next.add(a.id) : next.delete(a.id))
    mark(next)
  }
  return <dialog className="inv-picker" ref={dialog} onCancel={close} aria-labelledby="inv-pick-title">
    <header><h2 id="inv-pick-title">Choose papers</h2><button aria-label="Close" className="desk-icon" onClick={close}><X/></button></header>
    <p>Choose fewer papers to limit AI usage. This selection controls extraction, saved results and CSV export.</p>
    <div className="inv-pick-tools">
      <input type="search" className="input" aria-label="Find a paper" placeholder="Title, author, year or DOI" value={search} onChange={e => setSearch(e.target.value)}/>
      <select className="input" aria-label="Filter papers" value={scope} onChange={e => setScope(e.target.value)}>
        <option value="all">All papers</option><option value="selected">Selected</option>
        <option value="missing">No saved results</option><option value="full">Full text</option>
      </select>
    </div>
    <div className="inv-pick-actions">
      <button className="link" onClick={() => toggle(matches, true)}>Select matching ({matches.length})</button>
      <button className="link" onClick={() => mark(new Set())}>Clear all</button>
    </div>
    <div className="inv-pick-list">{!matches.length && <p>No matching papers.</p>}
      {matches.map(a => {
        const record = records.get(a.id)
        return <label key={a.id}>
          <input type="checkbox" checked={marked.has(a.id)} onChange={e => toggle([a], e.target.checked)}/>
          <span>{a.title}<small>{[a.year, a.access, record && record.status !== 'unavailable' ? 'Saved inventory' : 'No saved results'].filter(Boolean).join(' · ')}</small></span>
        </label>
      })}
    </div>
    <footer><button className="btn" onClick={close}>Cancel</button>
      <button className="btn primary" disabled={!marked.size} onClick={() => apply([...marked])}>Use {papersLabel(marked.size)}</button>
    </footer>
  </dialog>
}

function Resource({ group }: { group: InventoryGroup }): JSX.Element {
  const { workspace } = useResearch()
  const header = useRef<HTMLElement>(null)
  useEffect(() => {
    const anchor = header.current
    if (anchor && anchor.getBoundingClientRect().top < 0) anchor.scrollIntoView({ block: 'start' })
  }, [group.key])
  return <section className="inv-detail" aria-label="Papers and evidence">
    <header ref={header}><small>{inventoryKinds[group.kind]} · {papersLabel(group.papers.length)}</small>
      <h2>{group.name}</h2>
      {!!group.aliases.length && <p>Also recorded as {group.aliases.join(', ')}</p>}
    </header>
    {group.papers.map(({ article, record, items }) => <article key={article.id}>
      <h3>{article.title}</h3>
      <p className="inv-projects">{workspace.projects.filter(p => article.projects.includes(p.id)).map(p => p.name).join(' · ')}</p>
      <p className="inv-source">{[article.year, article.venue, coverage[record.status],
        record.status === 'partial' && record.totalPages && record.readPages + '/' + record.totalPages + ' pages'].filter(Boolean).join(' · ')}</p>
      {items.map((item, i) => <div className="inv-use" key={i}>
        <div><b data-role={item.role}>{roles[item.role]}</b><span>{item.confidence === 'high' ? 'High' : 'Medium'} confidence</span></div>
        {item.evidence.map((passage, j) => <blockquote key={j}>
          <p dir="auto">{passage.text}</p>
          <button className="link" onClick={() => openReader(article.id, inventoryPage(passage.location))}>
            <BookOpen/>{passage.location || 'Open reader'}
          </button>
        </blockquote>)}
      </div>)}
    </article>)}
  </section>
}

export default function Inventory(): JSX.Element {
  const { project } = useResearch()
  const [global, setGlobal] = useState(true)
  return <ProjectInventory key={global ? '*' : project.id} global={global} setGlobal={setGlobal}/>
}

function ProjectInventory({ global, setGlobal }: { global: boolean; setGlobal(next: boolean): void }): JSX.Element {
  const { project, articles: local, workspace, loading, refresh: syncWorkspace } = useResearch()
  const articles = global ? workspace.articles : local
  const projectId = global ? '*' : project.id
  const { state, dispatch } = useStore()
  const api = window.api.inventory
  const [data, setData] = useState<PaperInventory[]>([])
  const [status, setStatus] = useState<InventoryStatus | null>(null)
  const [auto, setAuto] = useState<Awaited<ReturnType<typeof api.automatic>>>()
  const [toggling, setToggling] = useState(false)
  const [provider, setProvider] = useState<ProviderId>()
  const [pending, setPending] = useState(false)
  const [busy, setBusy] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [fetching, setFetching] = useState(true)
  const [error, fail] = useState('')
  const [notice, notify] = useState('')
  const [picker, setPicker] = useState(false)
  const [ids, setIds] = useState<Set<string>>()
  const [force, setForce] = useState(false)
  const [kind, setKind] = useState<InventoryKind | ''>('')
  const [role, setRole] = useState<InventoryItem['role'] | ''>('')
  const [query, setQuery] = useState('')
  const [shared, setShared] = useState(false)
  const [key, select] = useState('')
  const [limit, setLimit] = useState(60)
  const revision = useRef(0)
  const request = useRef(0)
  const selectedProvider = provider ?? chooseProvider(state.tools, state.settings?.provider)
  const connected = available(state.tools, selectedProvider)
  const running = pending || !!status?.running || !!auto?.running
  const selected = useMemo(() => ids ? articles.filter(a => ids.has(a.id)) : articles, [ids, articles])
  const records = useMemo(() => inventoryRecords(data), [data])
  const chosen = useMemo(() => selected.flatMap(a => records.get(a.id) ?? []), [records, selected])
  const groups = useMemo(() => groupInventory(selected, chosen), [chosen, selected])
  const filtered = useMemo(() => filterInventory(groups, { kind, role, query, shared }), [groups, kind, role, query, shared])
  const group = filtered.find(g => g.key === key) ?? filtered[0]
  const saved = chosen.filter(r => r.status !== 'unavailable').length
  const names = new Map(articles.map(a => [a.id, a.title]))
  const failedIds = [...new Set([...(auto?.failedIds ?? []), ...(status?.errors ?? []).map(e => e.articleId)])].filter(id => names.has(id) && (!ids || ids.has(id)))
  const warnings = chosen.flatMap(r => (r.warnings ?? []).map(message => ({ articleId: r.articleId, message })))
  const failures = status?.errors.slice() ?? []
  for (const articleId of failedIds) {
    if (!failures.some(f => f.articleId === articleId)) failures.push({ articleId, message: 'Indexing failed. Retry this paper.' })
  }
  const issues = [...failures, ...warnings].filter(e => names.has(e.articleId) && (!ids || ids.has(e.articleId)))
  async function refresh(): Promise<void> {
    const n = ++request.current
    try {
      await Promise.all([
        api.automatic().then(next => { if (n === request.current) setAuto(next) }),
        api.list(projectId).then(next => { if (n === request.current) setData(next) })
      ])
    } catch (e) {
      if (n === request.current) fail(errorMessage(e))
    } finally { if (n === request.current) setFetching(false) }
  }

  useEffect(() => {
    const initial = revision.current
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = api.onChange(next => {
      if (!live || (next.projectId !== '*' && next.projectId !== projectId)) return
      revision.current++
      setStatus(next)
      if (!next.running) {
        clearTimeout(timer)
        timer = undefined
        setStopping(false)
        void refresh()
        void syncWorkspace()
      } else if (!timer) {
        timer = setTimeout(() => { timer = undefined; void refresh() }, 700)
      }
    })
    void api.status(projectId).then(next => {
      if (live && revision.current === initial) setStatus(next)
    }).catch(e => { if (live) fail(errorMessage(e)) })
    return () => { live = false; request.current++; clearTimeout(timer); off() }
  }, [api, projectId, syncWorkspace])
  useEffect(() => { if (state.screen === 'inventory') void refresh() }, [state.screen, articles, projectId])
  useEffect(() => { setLimit(60) }, [kind, query, role, shared])

  async function toggleAuto(): Promise<void> {
    if (!auto || toggling) return
    setToggling(true); fail('')
    try { await api.setAutomatic(!auto.enabled); await refresh() }
    catch (e) { fail(errorMessage(e)) }
    finally { setToggling(false) }
  }
  async function start(retry = false): Promise<void> {
    const targets = retry ? failedIds : selected.map(a => a.id)
    if (running || !targets.length) return
    setPending(true); setStopping(false); fail(''); notify('')
    setStatus({ projectId, running: false, total: targets.length, completed: 0, reused: 0, errors: [] })
    const run = ++revision.current
    try {
      const next = await api.start(projectId, targets, selectedProvider, retry || force)
      if (revision.current === run || !next.running) setStatus(next)
      if (!next.running) await refresh()
      setForce(false)
    } catch (e) {
      if (revision.current === run) setStatus(null)
      fail(errorMessage(e))
    }
    finally { setPending(false) }
  }
  async function stop(): Promise<void> {
    setStopping(true)
    try { await api.cancel(status?.projectId ?? projectId) }
    catch (e) { fail(errorMessage(e)); setStopping(false) }
  }
  async function exportCsv(): Promise<void> {
    setBusy(true); fail(''); notify('')
    try {
      const file = await api.exportCsv(projectId, selected.map(a => a.id))
      if (file) notify('Saved ' + file)
    } catch (e) { fail(errorMessage(e)) }
    finally { setBusy(false) }
  }
  const reset = (): void => { setQuery(''); setRole(''); setKind(''); setShared(false) }
  return <div className="page inv">
    <header className="inv-header">
      <div><h1>Research inventory</h1><p>Find datasets, encoders, models and methods across your library.</p></div>
      <button className="btn" onClick={() => dispatch({ t: 'screen', screen: 'graph' })}><Network/>Knowledge graph</button>
      <button className="btn" title="Export all saved resources for the chosen papers" disabled={!groups.length || busy}
        onClick={() => void exportCsv()}><Download/>Export CSV</button>
    </header>
    {(error || notice) && <div className="inv-message" role={error ? 'alert' : 'status'}>{error || notice}
      <button className="desk-icon" aria-label="Dismiss" onClick={() => { fail(''); notify('') }}><X/></button></div>}
    <section className="inv-setup" aria-label="Extraction settings">
      <div className="inv-auto">
        <div><b>Automatic indexing</b>
          <p>{!auto ? 'Checking indexing settings…' : auto.enabled ? 'New library papers are analyzed automatically using your selected provider.' :
            'New papers will wait for manual indexing.'}</p></div>
        {!!auto && <span>{auto.pending} queued · {auto.failed} failed</span>}
        <button className="inv-switch" type="button" role="switch" aria-label="Automatic indexing"
          aria-checked={!!auto?.enabled} disabled={toggling || !auto} onClick={() => void toggleAuto()}><i/>{auto?.enabled ? 'On' : 'Off'}</button>
      </div>
      {auto?.message && <p role="status">{auto.message}</p>}
      <div className="inv-actions">
        <select className="input" aria-label="Inventory scope" value={projectId} onChange={e => setGlobal(e.target.value === '*')}>
          <option value="*">All projects</option><option value={project.id}>{project.name}</option>
        </select>
        <button className="btn" disabled={!articles.length || running} onClick={() => setPicker(true)}>
          <Files/>{ids ? papersLabel(selected.length) + ' selected' : 'All papers (' + articles.length + ')'}<ChevronDown/>
        </button>
        <select className="input" aria-label="Manual indexing provider" disabled={running} value={selectedProvider}
          onChange={e => setProvider(e.target.value as ProviderId)}>
          {PROVIDERS.map(p => <option key={p.id} value={p.id} disabled={!available(state.tools, p.id)}
            title={providerStatus(state.tools, p.id)}>{p.name}</option>)}
        </select>
        {running ? <button className="btn stop" disabled={stopping} onClick={() => void stop()}><Square/>{stopping ? 'Stopping…' : auto?.running ? 'Stop and turn off' : 'Stop'}</button> :
          <button className="btn primary" disabled={loading || fetching || !selected.length || !connected} onClick={() => void start()}>
            <ListFilter/>{ids ? 'Index selected papers' : 'Index existing papers'}
          </button>}
      </div>
      <div className="inv-recheck">
        <label className="inv-check"><input type="checkbox" checked={force} disabled={running}
          onChange={e => setForce(e.target.checked)}/>Recheck saved papers</label>
        <p>{!connected ? providerStatus(state.tools, selectedProvider) + '. ' : ''}
          {force ? 'Rechecking uses AI even for saved results.' : 'Reuse saved results when possible. Choose fewer papers to limit AI usage.'}</p>
      </div>
      {(!!status?.total || running) && <div className="inv-progress" role="status">
        <span>{running ? 'Extracting' : status?.cancelled ? 'Stopped' : status?.errors.length ? 'Finished with errors' : 'Finished'}
          {status && ' · ' + status.completed + '/' + status.total + ' checked · ' + status.reused + ' reused'}</span>
        {status && running && <progress max={status.total || 1} value={status.completed}/>}
        {auto?.running && <span>Stopping also turns off automatic indexing.</span>}
        {status?.cancelled && !running && <span>Completed results are saved.</span>}
      </div>}
      {!!issues.length && <details className="inv-issues"><summary>{issues.length} extraction {issues.length === 1 ? 'issue' : 'issues'}</summary>
        {issues.map(({ articleId, message }, i) => <p key={i}><b>{names.get(articleId) || 'Paper'}</b> · {message}</p>)}
      </details>}
      {!!failedIds.length && !running && <button className="btn sm inv-retry" disabled={!connected} onClick={() => void start(true)}>
        Retry {failedIds.length} failed {failedIds.length === 1 ? 'paper' : 'papers'}
      </button>}
    </section>
    <div className="inv-coverage">
      <b>{saved} of {papersLabel(selected.length)} checked</b>
      {(Object.keys(coverage) as PaperInventory['status'][]).map(s => <span key={s}>{coverage[s]} · {chosen.filter(r => r.status === s).length}</span>)}
    </div>
    {!!chosen.length && <p className="inv-caption">Counts show distinct papers. Partial text and abstracts can miss resources. Check the quoted passages before drawing conclusions.</p>}
    {!groups.length ? <section className="inv-empty"><ListFilter/>
      <h2>{loading || fetching ? 'Loading saved inventory…' : !articles.length ? 'Add papers to this project' :
        running ? 'Checking selected papers…' : saved ? 'No supported resources found' : 'Build your resource lists'}</h2>
      {!articles.length && !loading ? <button className="btn" onClick={() => dispatch({ t: 'screen', screen: 'library' })}>Open library</button> :
        <p>Extract encoders, datasets, models, methods, metrics and tools. Each result links back to the text that supports it.</p>}
    </section> : <>
      <nav className="inv-kinds" aria-label="Resource types">
        {(['', ...kinds] as const).map(k => <button key={k} aria-pressed={k === kind} onClick={() => { setKind(k); select('') }}>
          {k ? inventoryKinds[k] : 'All'} <b>{k ? groups.filter(g => g.kind === k).length : groups.length}</b></button>)}
      </nav>
      <div className="inv-tools">
        <label><Search/><input type="search" className="input" placeholder="Search resources, papers or authors" aria-label="Search inventory"
          value={query} onChange={e => setQuery(e.target.value)}/></label>
        <select className="input" aria-label="Filter resources by reported role" value={role}
          onChange={e => setRole(e.target.value as typeof role)}>
          <option value="">Any role</option>{Object.entries(roles).map(([r, label]) => <option key={r} value={r}>{label}</option>)}
        </select>
        <label className="inv-check"><input type="checkbox" checked={shared} onChange={e => setShared(e.target.checked)}/>Shared by 2+ papers</label>
      </div>
      {!group ? <section className="inv-empty"><h2>No matching resources</h2><button className="link" onClick={reset}>Clear filters</button></section> :
        <div className="inv-grid">
          <nav className="inv-results" aria-label="Saved resources">
            <header><b>{filtered.length} {filtered.length === 1 ? 'resource' : 'resources'}</b><span>Papers</span></header>
            {filtered.slice(0, limit).map(g => <button key={g.key} aria-pressed={g.key === group.key} onClick={() => select(g.key)}>
              <span>{g.name}<small>{inventoryKinds[g.kind]}</small></span>
              <b>{g.papers.length}{g.key === group.key && <Check/>}</b>
            </button>)}
            {filtered.length > limit && <button className="link" onClick={() => setLimit(limit + 60)}>Show more</button>}
          </nav>
          <Resource key={group.key} group={group}/>
        </div>}
    </>}
    {picker && <ChoosePapers articles={articles} selected={selected} records={records} close={() => setPicker(false)}
      apply={next => { setIds(next.length === articles.length ? undefined : new Set(next)); setPicker(false); setForce(false); reset(); select('') }}/>}
  </div>
}
