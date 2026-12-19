import { useEffect, useMemo, useState } from 'react'
import { BookOpenText, GitFork, Network, Tags, Users } from 'lucide-react'
import type { Article } from '../../../shared/research'
import { inventoryKinds, type InventoryItem, type InventoryStatus, type PaperInventory } from '../../../shared/inventory'
import { errorMessage, useResearch } from '../research'
import { useStore } from '../store'
import { openReader } from '../reader-link'
import { inventoryPage, type InventoryGroup } from './inventory-model'
import { inventoryGraph, paperGraph } from './notebook-model'

type Filter = { key: 'authors' | 'terms'; name: string } | { key: 'citations' }

type GraphProps = { scope: string; articles: Article[]; focus: Article; select: (id: string) => void }
const roles: Record<InventoryItem['role'], string> = { introduced: 'Introduced', used: 'Used', trained: 'Trained', tested: 'Tested', baseline: 'Baseline' }
const scopeNames = { full: 'Full text', partial: 'Partial text', abstract: 'Abstract only', unavailable: 'Unavailable' }

export default function PaperGraph({ initialPaper, visible }: { initialPaper?: string; visible: boolean }): JSX.Element {
  const { workspace } = useResearch()
  const [methods, setMethods] = useState(true)
  const [selected, select] = useState(initialPaper)
  const [scope, setScope] = useState('*')
  const articles = useMemo(() => scope === '*' ? workspace.articles : workspace.articles.filter(a => a.projects.includes(scope)), [scope, workspace.articles])
  const focus = articles.find(a => a.id === selected) ?? articles[0]
  const { dispatch } = useStore()
  return <>
    <header className="nb-graph-tools nb-row">
      <div className="nb-tabs" role="group" aria-label="Graph relationships">
        <button aria-pressed={methods} onClick={() => setMethods(true)}>Methods and datasets</button>
        <button aria-pressed={!methods} onClick={() => setMethods(false)}>Authors, concepts and citations</button>
      </div>
      <select className="input" aria-label="Filter graph by project" value={scope} onChange={e => setScope(e.target.value)}>
        <option value="*">All projects · {workspace.articles.length} papers</option>
        {workspace.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <button className="btn sm" onClick={() => dispatch({ t: 'screen', screen: 'inventory' })}>Extract methods</button>
    </header>
    {!focus ? <div className="card empty">
      <h3>{scope === '*' ? 'Your library is empty' : 'No papers in this project'}</h3>
      <button className="btn" onClick={() => dispatch({ t: 'screen', screen: 'library' })}>Open Library</button>
    </div> : methods ? <ResourceGraph scope={scope} key={scope} articles={articles} visible={visible} /> : <>
      <select className="input nb-choose" aria-label="Choose paper" value={focus.id} onChange={e => select(e.target.value)}>
        {articles.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}
      </select>
      <CitationGraph key={scope + focus.id} focus={focus} articles={articles} scope={scope} select={select} />
    </>}
  </>
}

function ResourceGraph({ scope, articles, visible }: Pick<GraphProps, 'scope' | 'articles'> & { visible: boolean }): JSX.Element {
  const [records, setRecords] = useState<PaperInventory[]>()
  const [status, setStatus] = useState<InventoryStatus>()
  const [error, setError] = useState('')
  const [kind, setKind] = useState('')
  const [paper, setPaper] = useState('')
  const [query, setQuery] = useState('')
  const [selection, select] = useState('')
  useEffect(() => {
    if (!visible) return
    let live = true, received = false, loading = false, queued = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = (): void => {
      timer = undefined
      // Read the central index at most once at a time, even when many papers finish together.
      if (loading) { queued = true; return }
      loading = true
      void window.api.inventory.list('*').then(items => {
        if (live) { setRecords(items); setError('') }
      }).catch(e => { if (live) setError(errorMessage(e)) }).finally(() => {
        loading = false
        if (live && queued) { queued = false; clearTimeout(timer); refresh() }
      })
    }
    const off = window.api.inventory.onChange(next => {
      if (!live || (scope !== '*' && next.projectId !== '*' && next.projectId !== scope)) return
      received = true
      setStatus(next)
      if (!next.running) { clearTimeout(timer); refresh() }
      else if (!timer) timer = setTimeout(refresh, 500)
    })
    refresh()
    void window.api.inventory.status('*').then(s => { if (live && !received) setStatus(s ?? undefined) })
      .catch(e => { if (live) setError(errorMessage(e)) })
    return () => { live = false; off(); clearTimeout(timer) }
  }, [scope, visible])
  const groups = useMemo(() => inventoryGraph(scope, articles, records ?? []), [scope, articles, records])
  const q = query.trim().toLowerCase()
  const matches = groups.filter(g => (!kind || g.kind === kind) && (!paper || g.papers.some(p => p.article.id === paper)) &&
    (!q || [g.name, ...g.aliases].some(name => name.toLowerCase().includes(q))))
  const current = matches.find(g => g.key === selection) ?? matches[0]
  const shared = groups.filter(g => g.papers.length > 1).length
  return <section className="card nb-map" aria-label="Methods and datasets">
    <header className="nb-row">
      <h2>{scope === '*' ? 'Resources across the library' : 'Library resources in this project'}</h2>
      <span className="num">{groups.length} extracted · {shared} shared across papers</span>
    </header>
    {status?.running && <p role="status">Extracting methods · {status.completed} of {status.total} papers</p>}
    {error && <p role="alert" className="alert">{error}</p>}
    {!records ? !error && <p role="status">Loading resources…</p> : groups.length === 0 ? <div className="empty">
      <Network size={30} />
      <h3>No resource links yet</h3>
      <p>Choose Extract methods to check automatic indexing or add papers to the research inventory.</p>
    </div> : <>
      <div className="nb-filters">
        <input className="input" type="search" aria-label="Search resources" placeholder="Find an encoder, dataset or method" value={query} onChange={e => setQuery(e.target.value)} />
        <select className="input" aria-label="Resource type" value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">All resource types</option>
          {Object.entries(inventoryKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <select className="input" aria-label="Resources used by paper" value={paper} onChange={e => setPaper(e.target.value)}>
          <option value="">All papers</option>
          {articles.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}
        </select>
      </div>
      {!current ? <p className="nb-no-resource">No resources match these filters. <button className="link" onClick={() => { setPaper(''); setKind(''); setQuery('') }}>Clear filters</button></p> : <>
        <div className="nb-resources">
          <div className="nb-resource-list" role="group" aria-label="Select a resource">
            {matches.map(group => <button key={group.key} aria-pressed={current.key === group.key} onClick={() => select(group.key)}>
              <strong>{group.name}</strong>
              <small>{inventoryKinds[group.kind]} · {group.papers.length} {group.papers.length === 1 ? 'paper' : 'papers'}</small>
            </button>)}
          </div>
          <ResourceNetwork key={current.key + '/' + paper} group={current} paper={paper} />
        </div>
        <footer>Select a paper to inspect its evidence. A baseline is a comparison method. “Introduced” reflects the authors’ claim and does not establish priority.</footer>
      </>}
    </>}
  </section>
}

function ResourceNetwork({ group, paper }: { group: InventoryGroup; paper: string }): JSX.Element {
  const [selected, setSelected] = useState(paper)
  const [limit, setLimit] = useState(6)
  const priority = (p: InventoryGroup['papers'][number]): number =>
    p.article.id === paper ? 2 : p.items.some(item => item.role === 'introduced') ? 1 : 0
  const ordered = [...group.papers].sort((a, b) => priority(b) - priority(a))
  const current = ordered.find(p => p.article.id === selected) ?? ordered[0]
  const nodes = (side: number): JSX.Element => <div className="nb-leaves">
    {ordered.slice(0, limit).filter((_, i) => i % 2 === side).map(({ article, items }) => <button key={article.id}
      className="nb-leaf" aria-pressed={article.id === current.article.id} onClick={() => setSelected(article.id)}>
      <small>{[...new Set(items.map(item => roles[item.role]))].join(' · ')}{article.year ? ' · ' + article.year : ''}</small>
      <b title={article.title}>{article.title}</b>
    </button>)}
  </div>
  return <div className="nb-resource-view">
    <div className="nb-branches">
      {nodes(0)}
      <div className="nb-hub">
        <small>{inventoryKinds[group.kind]}</small>
        <h3>{group.name}</h3>
        <span>{ordered.length} {ordered.length === 1 ? 'paper' : 'papers'}</span>
      </div>
      {nodes(1)}
    </div>
    {ordered.length > limit && <button className="link" onClick={() => setLimit(limit + 6)}>Show more papers ({ordered.length - limit})</button>}
    <section className="nb-proof" aria-label="Resource evidence">
      <h3>{current.article.title}</h3>
      <small>{scopeNames[current.record.status]}{current.record.totalPages > 0 && ' · ' + current.record.readPages + ' of ' + current.record.totalPages + ' pages checked'}</small>
      {current.items.map((item, i) => <div key={i}>
        <b>{roles[item.role]} · {item.name}</b>
        {item.evidence.map((source, j) => <div key={j}>
          <blockquote>{source.text}</blockquote>
          <button className="link" onClick={() => openReader(current.article.id, inventoryPage(source.location))}>Open reader · {source.location}</button>
        </div>)}
      </div>)}
    </section>
  </div>
}

function CitationGraph({ focus, select, scope, articles }: GraphProps): JSX.Element {
  const { workspace } = useResearch()
  const graph = useMemo(() => paperGraph(scope, focus, articles, workspace.claims), [scope, focus, articles, workspace.claims])
  const [filter, setFilter] = useState<Filter>()
  const [limit, setLimit] = useState(6)
  const matches = graph.related.filter(link => !filter || (filter.key === 'citations'
    ? link.citations.length > 0 : link[filter.key].includes(filter.name)))
  const nodes = (key: 'authors' | 'terms', items: string[]) => <div className="nb-nodes">
    {items.length === 0 ? <span className="muted">None recorded</span> : items.map(name => {
      const active = filter?.key === key && filter.name === name
      return <button className="nb-node" key={name} aria-pressed={active}
        onClick={() => setFilter(active ? undefined : { key, name })}>{name}</button>
    })}
  </div>
  return <section className="card nb-map" aria-label="Paper relationships">
    <header className="nb-row">
      <h2>{scope === '*' ? 'Connections across the library' : 'Connections in this project'}</h2>
      <button className="btn sm" aria-pressed={filter?.key === 'citations'}
        onClick={() => setFilter(filter?.key === 'citations' ? undefined : { key: 'citations' })}>
        <GitFork size={14} />Co-cited only
      </button>
      {filter && <button className="link" onClick={() => setFilter(undefined)}>Clear filter</button>}
    </header>
    <p>Choose an author or concept to filter related papers. Select a paper to explore its connections.</p>
    <div className="nb-network">
      <div className="nb-meta">
        <section>
          <h3><Users size={15} />Authors</h3>
          {nodes('authors', graph.authors)}
        </section>
        <section>
          <h3><Tags size={15} />Concepts from title</h3>
          {nodes('terms', graph.concepts)}
        </section>
      </div>
      <div className="nb-focus">
        <BookOpenText size={23} />
        <h3>{focus.title}</h3>
        <small>{[focus.year, focus.venue].filter(Boolean).join(' · ')}</small>
        <button className="btn sm primary" onClick={() => openReader(focus.id)}>Open reader</button>
      </div>
      <div className="nb-links">
        <h3>Related papers · {matches.length}</h3>
        {!matches.length && <p className="muted">{filter ? 'No papers match this filter.' : 'No shared authors, terms or co-citations found.'}</p>}
        {matches.slice(0, limit).map(({ article, terms, authors, citations }) =>
          <article className="nb-edge" key={article.id}>
            <button onClick={() => select(article.id)}>{article.title}</button>
            {authors.length > 0 && <p><b>Shared author</b> · {authors.join(', ')}</p>}
            {terms.length > 0 && <p><b>Shared concept</b> · {terms.join(', ')}</p>}
            {citations.length > 0 && <details>
              <summary>Co-cited in {citations.length} {citations.length === 1 ? 'paragraph' : 'paragraphs'}</summary>
              {citations.map((claim, i) => <blockquote key={i}>
                <b>{focus.runs.find(r => r.id === claim.runId)?.title}</b> {claim.text}
              </blockquote>)}
            </details>}
          </article>)}
        {matches.length > limit && <button className="link" onClick={() => setLimit(n => n + 6)}>Show more papers</button>}
      </div>
    </div>
    <footer>Author links match names. Concepts match title terms. Co-cited papers appear together in a paragraph from a project run. They may not cite each other.</footer>
  </section>
}
