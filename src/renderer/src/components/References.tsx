import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { BookMarked, ChevronDown, ChevronLeft, ChevronRight, Copy, Download, Folder, FolderPlus, Search, Tag, Upload, X } from 'lucide-react'
import type { RunSummary } from '../../../shared/ipc'
import { DEFAULT_PROJECT, type Article } from '../../../shared/research'
import { exportFormats, type ExportContent, type ExportFormat, type LabelKind, type ReferenceDetails } from '../../../shared/references'
import { errorMessage, useResearch } from '../research'
import './references.css'

const contentNames = { references: 'References', notes: 'Project notes', matrix: 'Evidence matrix', review: 'Saved review' }
const formats = { bib: 'BibTeX', ris: 'RIS', docx: 'Word', xlsx: 'Excel', md: 'Markdown', tex: 'LaTeX', pdf: 'PDF' }
const pageSize = 20
const citation = (article: Article): string => [article.authors.join(' · '), article.year && '(' + article.year + ')',
  article.title, article.venue, article.doi && 'https://doi.org/' + article.doi].filter(Boolean).join('. ')

function Dialog({ title, close, children }: { title: string; close(): void; children: ReactNode }): JSX.Element {
  const element = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = element.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="ref-dialog" ref={element} aria-labelledby="ref-dialog-title" onCancel={e => { e.preventDefault(); close() }}>
    <header><h2 id="ref-dialog-title">{title}</h2><button className="desk-icon" onClick={close} aria-label="Close"><X/></button></header>
    {children}
  </dialog>
}

export default function References(): JSX.Element {
  const { project } = useResearch()
  return <ProjectReferences key={project.id}/>
}

function ProjectReferences(): JSX.Element {
  const { articles, project, workspace, refresh, loading } = useResearch()
  const [details, setDetails] = useState<ReferenceDetails[]>([])
  const [reviews, setReviews] = useState<RunSummary[]>([])
  const [marked, setMarked] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')
  const [collection, setCollection] = useState('')
  const [tag, setTag] = useState('')
  const [order, setOrder] = useState('recent')
  const [page, setPage] = useState(1)
  const [opened, setOpened] = useState('')
  const [dialog, setDialog] = useState<LabelKind | 'export'>()
  const [value, setValue] = useState('')
  const [remove, setRemove] = useState(false)
  const [content, setContent] = useState<ExportContent>('references')
  const [format, setFormat] = useState<ExportFormat>('bib')
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const selectAll = useRef<HTMLInputElement>(null)
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    const fail = (e: unknown): void => { if (live) setError(errorMessage(e)) }
    void window.api.references.list(project.id).then(items => { if (live) setDetails(items) }).catch(fail)
    void window.api.listRuns().then(items => {
      if (live) setReviews(items.filter(r => r.kind === 'review' && r.status === 'done' && (r.projectId ?? DEFAULT_PROJECT) === project.id))
    }).catch(fail)
    return () => { live = false }
  }, [project.id])
  useEffect(() => { setPage(1) }, [query, tag, collection, order])
  const index = useMemo(() => new Map(details.map(item => [item.id, item])), [details])
  const labels = (kind: LabelKind): string[] => [...new Set(details.flatMap(item => item[kind]))].sort((a, b) => a.localeCompare(b))
  const collections = labels('collections')
  const tags = labels('tags')
  const matches = useMemo(() => {
    const words = query.toLowerCase().trim().split(/\s+/)
    return articles.filter(a => {
      const d = index.get(a.id)
      if ((collection && !d?.collections.includes(collection)) || (tag && !d?.tags.includes(tag))) return false
      const text = [a.title, a.doi, a.venue, ...a.authors, a.year, d?.key, d?.tags.join(' '), d?.collections.join(' ')].join(' ').toLowerCase()
      return words.every(w => text.includes(w))
    }).sort((a, b) => (order === 'recent' ? b.addedAt - a.addedAt : order === 'year' ? (b.year ?? 0) - (a.year ?? 0) :
      order === 'author' ? (a.authors[0] ?? '').localeCompare(b.authors[0] ?? '') : 0) || a.title.localeCompare(b.title))
  }, [articles, collection, tag, query, index, order])
  const pages = Math.max(1, Math.ceil(matches.length / pageSize))
  const current = Math.min(pages, page)
  const visible = matches.slice((current - 1) * pageSize, current * pageSize)
  const selected = articles.filter(a => marked.has(a.id)).map(a => a.id)
  const chosen = selected.length ? selected : matches.map(a => a.id)
  const checked = matches.filter(a => marked.has(a.id)).length
  useLayoutEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = checked > 0 && checked < matches.length
  }, [checked, matches.length])
  const matrices = workspace.results.filter(m => m.projectId === project.id && m.mode === 'matrix')
  const sources = content === 'matrix' ? matrices.map(m => ({ id: m.id, name: m.prompt || 'Evidence matrix', time: m.createdAt })) :
    content === 'review' ? reviews.map(r => ({ id: r.runId, name: r.title, time: r.startedAt })) : []
  const sourceId = sources.find(s => s.id === source)?.id ?? sources[0]?.id
  const reset = (): void => { setQuery(''); setTag(''); setCollection(''); setPage(1) }
  const toggle = (items: Article[], on: boolean): void => {
    const next = new Set(marked)
    for (const item of items) if (on) next.add(item.id); else next.delete(item.id)
    setMarked(next)
  }
  const open = (kind: LabelKind | 'export'): void => {
    setValue(''); setRemove(false); setError(''); setNotice(''); setDialog(kind)
  }
  const close = (): void => {
    if (!busy) { setDialog(undefined); setError('') }
  }
  async function action(run: () => Promise<void>): Promise<void> {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { await run() } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  async function importFile(): Promise<void> {
    const result = await window.api.references.importFile(project.id)
    if (!result) return
    setDetails(result.details)
    await refresh()
    reset(); setMarked(new Set()); setOrder('recent')
    setNotice(result.count + ' references imported or matched.' + (result.skipped ? ' Skipped ' + result.skipped + ' without a title.' : ''))
  }
  async function label(): Promise<void> {
    if (!dialog || dialog === 'export') return
    const next = await window.api.references.label({ projectId: project.id, ids: selected, kind: dialog, value, remove })
    setDetails(next)
    if (!next.some(d => d.tags.includes(tag))) setTag('')
    if (!next.some(d => d.collections.includes(collection))) setCollection('')
    setDialog(undefined)
    setNotice((remove ? 'Removed “' : 'Applied “') + value.trim() + '” ' + (remove ? 'from ' : 'to ') + selected.length + ' references.')
  }
  async function exportFile(): Promise<void> {
    const file = await window.api.references.exportFile({
      projectId: project.id, content, format, sourceId, ids: content === 'references' ? chosen : undefined
    })
    if (file) { setNotice('Saved ' + file); setDialog(undefined) }
  }
  const feedback = (error || notice) && <div className="ref-feedback" role={error ? 'alert' : 'status'}>
    {error || notice}<button className="desk-icon" onClick={() => { setError(''); setNotice('') }} aria-label="Dismiss"><X/></button>
  </div>
  return <div ref={top} className="page ref-page">
    <header className="ref-head">
      <div><h1>References</h1><p>{articles.length} records in {project.name}</p></div>
      <button className="btn" disabled={busy} onClick={() => void action(importFile)} title="Import a Zotero RIS or BibTeX export"><Upload/>Import RIS or BibTeX</button>
      <button className="btn primary" disabled={busy} onClick={() => open('export')}><Download/>Export</button>
    </header>
    {!dialog && feedback}
    <div className="ref-tools">
      <label><Search/><input type="search" className="input" placeholder="Title, author, DOI or tag" aria-label="Search references"
        value={query} onChange={e => setQuery(e.target.value)}/></label>
      <label><Folder/><select className="input" aria-label="Filter by collection" value={collection} onChange={e => setCollection(e.target.value)}>
        <option value="">All collections</option>{collections.map(s => <option key={s}>{s}</option>)}
      </select></label>
      <label><Tag/><select className="input" aria-label="Filter by tag" value={tag} onChange={e => setTag(e.target.value)}>
        <option value="">All tags</option>{tags.map(s => <option key={s}>{s}</option>)}
      </select></label>
      <select className="input" aria-label="Sort references" value={order} onChange={e => setOrder(e.target.value)}>
        <option value="recent">Recent first</option><option value="author">Author</option><option value="year">Newest year</option><option value="title">Title A–Z</option>
      </select>
    </div>
    <section className="ref-list" aria-label="Project references">
      <div className="ref-bar">
        <input ref={selectAll} type="checkbox" aria-label="Select all matching references" disabled={!matches.length}
          checked={!!checked && checked === matches.length} onChange={e => toggle(matches, e.target.checked)}/>
        {selected.length ? <><b>{selected.length} selected</b>
          <button className="link" onClick={() => setMarked(new Set())}>Clear</button></> : <b>{matches.length} references</b>}
        <button className="btn sm" disabled={!selected.length || busy} onClick={() => open('collections')}><FolderPlus/>Collection</button>
        <button className="btn sm" disabled={!selected.length || busy} onClick={() => open('tags')}><Tag/>Tag</button>
      </div>
      {!visible.length && <div className="ref-empty"><BookMarked/><h2>{loading ? 'Loading references…' : articles.length ? 'No matching references' : 'Start a bibliography'}</h2>
        {!loading && (articles.length ? <button className="link" onClick={reset}>Clear filters</button> :
          <p>Import RIS or BibTeX from Zotero or another reference manager. Papers saved to this project also appear here.</p>)}</div>}
      {visible.map(a => {
        const d = index.get(a.id)
        const expanded = opened === a.id
        return <article key={a.id} data-selected={marked.has(a.id)}>
          <input type="checkbox" checked={marked.has(a.id)} onChange={e => toggle([a], e.target.checked)} aria-label={'Select ' + a.title}/>
          <div className="ref-entry">
            <button className="ref-title" aria-expanded={expanded} onClick={() => setOpened(expanded ? '' : a.id)}>{a.title}<ChevronDown/></button>
            <p>{[a.authors.join(', '), a.venue].filter(Boolean).join(' · ') || 'Publication details unavailable'}</p>
            {!!d && (!!d.collections.length || !!d.tags.length) && <div className="ref-pills">
              {d.collections.map(s => <button key={'c' + s} onClick={() => setCollection(s)}><Folder/>{s}</button>)}
              {d.tags.map(s => <button key={'t' + s} onClick={() => setTag(s)}><Tag/>{s}</button>)}
            </div>}
            {expanded && <div className="ref-detail"><strong>{a.access}</strong>
              {a.doi && <span>DOI {a.doi}</span>}{d?.key && <span>BibTeX key · {d.key}</span>}
              {d?.url && <span>{d.url}</span>}
              <p>{a.abstract || 'No abstract saved.'}</p></div>}
          </div>
          <span className="ref-year">{a.year ?? '—'}</span>
          <button className="desk-icon" title="Copy plain-text reference" aria-label={'Copy ' + a.title} onClick={() => void action(async () => {
            await navigator.clipboard.writeText(citation(a)); setNotice('Reference copied.')
          })}><Copy/></button>
        </article>
      })}
    </section>
    {pages > 1 && <footer className="ref-pages">
      <button className="btn sm" disabled={current <= 1} onClick={() => { setPage(current - 1); top.current?.scrollIntoView() }}><ChevronLeft/>Previous</button>
      Page {current} of {pages}
      <button className="btn sm" disabled={current >= pages} onClick={() => { setPage(current + 1); top.current?.scrollIntoView() }}>Next<ChevronRight/></button>
    </footer>}
    {dialog && dialog !== 'export' && <Dialog close={close} title={(dialog === 'tags' ? 'Tags' : 'Collections') + ' · ' + selected.length + ' selected'}>
      <form onSubmit={e => { e.preventDefault(); void action(label) }}>
        <label>Action<select className="input" value={remove ? 'remove' : 'add'} onChange={e => { setRemove(e.target.value === 'remove'); setValue('') }}>
          <option value="add">{dialog === 'tags' ? 'Apply tag' : 'Add to collection'}</option>
          <option value="remove">{dialog === 'tags' ? 'Remove tag' : 'Remove from collection'}</option>
        </select></label>
        <label>{dialog === 'tags' ? 'Tag' : 'Collection'}
          {remove ? <select className="input" value={value} onChange={e => setValue(e.target.value)}>
            <option value="">Choose a name</option>{labels(dialog).filter(s => selected.some(id => index.get(id)?.[dialog].includes(s))).map(s => <option key={s}>{s}</option>)}
          </select> : <input maxLength={100} className="input" list="ref-labels" value={value} onChange={e => setValue(e.target.value)} placeholder="Choose or type a new name"/>}
        </label>
        <datalist id="ref-labels">{labels(dialog).map(s => <option key={s} value={s}/>)}</datalist>
        {feedback}<footer><button className="btn" type="button" onClick={close}>Cancel</button>
          <button className="btn primary" disabled={!value.trim() || busy}>{remove ? 'Remove' : 'Apply'}</button></footer>
      </form>
    </Dialog>}
    {dialog === 'export' && <Dialog title="Export project material" close={close}>
      <form onSubmit={e => { e.preventDefault(); void action(exportFile) }}>
        <label>Content<select className="input" value={content} onChange={e => {
          const next = e.target.value as ExportContent
          setContent(next); setSource(''); setError('')
          if (next !== 'references' && (format === 'bib' || format === 'ris')) setFormat(next === 'matrix' ? 'xlsx' : 'docx')
        }}>
          {Object.entries(contentNames).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
        </select></label>
        {content === 'references' ? <p>{chosen.length} {selected.length ? 'selected' : 'matching'} references. RIS and BibTeX work with Zotero offline.</p> :
          content === 'notes' ? <p>All project notes, quoted passages and saved reading notes.</p> :
            <label>{contentNames[content]}<select className="input" value={sourceId || ''} onChange={e => setSource(e.target.value)}>
              {!sources.length && <option value="">No saved results in this project</option>}
              {sources.map(s => <option key={s.id} value={s.id}>{new Date(s.time).toLocaleDateString()} · {s.name}</option>)}
            </select></label>}
        <fieldset><legend>File format</legend><div className="ref-formats">
          {exportFormats.filter(f => content === 'references' || (f !== 'bib' && f !== 'ris')).map(f =>
            <button type="button" key={f} aria-pressed={format === f} onClick={() => setFormat(f)}>{formats[f]} <small>.{f}</small></button>)}
        </div></fieldset>
        {feedback}<footer><button className="btn" type="button" onClick={close}>Cancel</button>
          <button className="btn primary" disabled={busy || (content === 'references' ? !chosen.length : content !== 'notes' && !sourceId)}>
            <Download/>{busy ? 'Exporting…' : 'Save as…'}
          </button></footer>
      </form>
    </Dialog>}
  </div>
}
