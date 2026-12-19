import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDownWideNarrow, ArrowUpRight, BookOpen, ChevronLeft, ChevronRight, ExternalLink,
  FileSearch, FileText, FolderPlus, LibraryBig, Lightbulb, LoaderCircle, MessageSquareText,
  Paperclip, RefreshCw, RotateCw, Search, Star, TableProperties, Upload, X
} from 'lucide-react'
import type { Article } from '../../../shared/research'
import { errorMessage, useResearch } from '../research'
import { useStore } from '../store'
import { openReader } from '../reader-link'
import { documentPath, inScope, pageNumbers, searchArticles, sortedArticles, type Scope, type Order } from './library-model'
import './library.css'

const filters: [Scope, string][] = [['all', 'All papers'], ['full', 'Full text'], ['needs', 'Needs full text'], ['starred', 'Starred']]
const fileLabel = (path: string): string => /\.txt$/i.test(path) ? 'Open text' : 'Open PDF'
const dateLabel = (time: number): string => new Date(time).toLocaleDateString(undefined, { dateStyle: 'medium' })

function Access({ article }: { article: Article }): JSX.Element {
  const status = documentPath(article.file) ? article.access : article.abstract ? 'Abstract only' : 'Missing'
  return <span className="lib-access" data-access={status}>{status}</span>
}

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }): JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog ref={dialog} className="lib-dialog" aria-labelledby="lib-dialog-title" onCancel={close}>
      <header>
        <h2 id="lib-dialog-title">{title}</h2>
        <button className="lib-icon" aria-label="Close dialog" onClick={close}><X /></button>
      </header>
      {children}
    </dialog>
  )
}

export default function Library(): JSX.Element {
  const { project } = useResearch()
  return <ProjectLibrary key={project.id} />
}

function ProjectLibrary(): JSX.Element {
  const { workspace, project, articles, libraryScope, refresh, update, busy, loading, openAnalysis, search, setSearch } = useResearch()
  const { dispatch } = useStore()
  const [automatic, setAutomatic] = useState<boolean>()
  useEffect(() => {
    let live = true
    void window.api.inventory.automatic().then(s => { if (live) setAutomatic(s.enabled) })
    return () => { live = false }
  }, [])
  const [scope, setScope] = useState<Scope>(libraryScope)
  const [order, setOrder] = useState<Order>('recent')
  const [size, setSize] = useState(() => {
    const saved = Number(localStorage.getItem('library.pageSize'))
    return [6, 12, 24].includes(saved) ? saved : 6
  })
  const [page, setPage] = useState(1)
  const [marked, setMarked] = useState<string[]>([])
  const [detail, setDetail] = useState('')
  const [sharing, setSharing] = useState<string[]>([])
  const [destination, setDestination] = useState('')
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const [operation, setOperation] = useState('')
  const [recovering, setRecovering] = useState(false)
  const cancelled = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const selectPage = useRef<HTMLInputElement>(null)
  const blocked = !!operation || busy
  const article = articles.find(a => a.id === detail)
  const selected = articles.filter(a => marked.includes(a.id)).map(a => a.id)
  const projects = workspace.projects.filter(p => p.id !== project.id)
  const matching = useMemo(() => searchArticles(articles, project.id, search), [articles, project.id, search])
  const rows = useMemo(() => sortedArticles(matching, scope, order), [matching, scope, order])
  const total = Math.max(1, Math.ceil(rows.length / size))
  const current = Math.min(page, total)
  const start = (current - 1) * size
  const visible = rows.slice(start, start + size)
  const checked = visible.filter(a => marked.includes(a.id)).length
  const all = visible.length > 0 && checked === visible.length

  useEffect(() => { setPage(1) }, [search, scope, order, size])
  useEffect(() => { if (page > total) setPage(total) }, [total, page])
  useLayoutEffect(() => {
    if (selectPage.current) selectPage.current.indeterminate = checked > 0 && !all
  }, [checked, all])
  useEffect(() => {
    if (!notice || notice.error) return
    const timer = setTimeout(() => setNotice(undefined), 3800)
    return () => clearTimeout(timer)
  }, [notice])

  function go(n: number): void {
    setPage(n)
    root.current?.closest('main')?.scrollTo({ top: 0 })
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('.lib-grid')?.focus({ preventScroll: true }))
  }

  function toggle(ids: string[], on: boolean): void {
    setMarked(prev => on ? [...new Set([...prev, ...ids])] : prev.filter(id => !ids.includes(id)))
  }

  async function perform(message: string, action: () => Promise<void>): Promise<void> {
    if (operation) return
    setNotice(undefined)
    cancelled.current = false
    setOperation(message)
    try {
      await action()
    } catch (err) {
      setNotice(cancelled.current ? { text: 'Stopped saving papers.' } : { text: errorMessage(err) || 'Could not update the library. Please retry.', error: true })
    } finally {
      setRecovering(false)
      setOperation('')
    }
  }

  function importFiles(target?: Article): void {
    void perform(target ? 'Attaching PDF…' : 'Importing PDFs…', async () => {
      const files = await window.api.pickPdfs()
      if (!files.length) return
      if (target) {
        if (files.length !== 1) throw new Error('Select one PDF for this paper.')
        if (!window.confirm('Attach “' + files[0].split(/[\\/]/).pop() + '” to “' + target.title + '”? Check that they are the same paper.')) return
        setRecovering(true)
        await update({ type: 'attach', id: target.id, file: files[0] })
        setNotice({ text: 'PDF attached.' })
      } else {
        if (files.length > 40) throw new Error('Import up to 40 PDFs at a time.')
        setRecovering(true)
        await update({ type: 'import', projectId: project.id, files })
        setSearch('')
        setScope('all')
        setOrder('recent')
        go(1)
        setNotice({ text: 'Import complete. Duplicate papers share a library entry.' })
      }
    })
  }

  function share(ids: string[]): void {
    setDetail('')
    setSharing(ids)
    setDestination(projects.find(p => articles.some(a => ids.includes(a.id) && !a.projects.includes(p.id)))?.id ?? '')
  }

  function openFile(a: Article): void {
    const file = documentPath(a.file)
    if (file) void perform('Opening document…', async () => {
      try { await window.api.openPath(file) } catch {
        throw new Error('Could not open the document. Refresh the library or check your default PDF or text reader.')
      }
    })
  }

  function recover(a: Article): JSX.Element {
    return <>
      {a.origin === 'web' && <button className="btn sm" disabled={blocked}
        onClick={() => void perform('Looking for an open copy…', async () => {
          setRecovering(true)
          await update({ type: 'retry', id: a.id })
          setNotice({ text: 'Saved a new copy. Check the reading status for coverage.' })
        })}>
        <RotateCw />Retry download
      </button>}
      <button className="btn sm" disabled={blocked} onClick={() => importFiles(a)}><Paperclip />Attach PDF</button>
    </>
  }

  const feedback = operation ? <div className="lib-message" role="status"><LoaderCircle className="lib-spin" />{operation}
    {recovering && <button className="btn sm" onClick={() => {
      cancelled.current = true
      setOperation('Stopping…')
      setRecovering(false)
      void window.api.cancelRecovery().catch(() => { cancelled.current = false; setOperation('Still saving…'); setRecovering(true) })
    }}>Cancel</button>}
  </div> :
    notice && <div className="lib-message" role={notice.error ? 'alert' : 'status'}>
      {notice.text}<button aria-label="Dismiss message" className="lib-icon" onClick={() => setNotice(undefined)}><X /></button>
    </div>

  return (
    <div ref={root} className="page lib-page">
      <header className="lib-head">
        <h1>Library</h1>
        <button className="btn lib-refresh" title="Refresh library" aria-label="Refresh library" disabled={blocked}
          onClick={() => void perform('Refreshing library…', refresh)}><RefreshCw /></button>
        <button className="btn primary" disabled={blocked} title="Import up to 40 PDFs" onClick={() => importFiles()}><Upload />Import PDFs</button>
      </header>
      {automatic !== undefined && <div className="hint">
        {automatic ? 'Your selected AI provider analyzes new library papers automatically. ' : 'Automatic indexing is off. '}
        <button className="link" onClick={() => dispatch({t:'screen',screen:'inventory'})}>Manage research inventory</button>
      </div>}
      <div className="lib-filters" role="group" aria-label="Filter papers">
        {filters.map(([id, label]) => (
          <button key={id} aria-pressed={scope === id} onClick={() => setScope(id)}>
            {id === 'starred' && <Star />}{label}<span>{id === 'all' ? matching.length : matching.filter(a => inScope(a, id)).length}</span>
          </button>
        ))}
      </div>
      <div className="lib-tools">
        <label className="lib-search">
          <Search />
          <input type="search" className="input" aria-label="Search library" placeholder="Search titles, authors, DOI or runs"
            value={search} onChange={e => setSearch(e.target.value)} />
        </label>
        <label className="lib-sort">
          <ArrowDownWideNarrow />
          <select className="input" aria-label="Sort papers" value={order} onChange={e => setOrder(e.target.value as Order)}>
            <option value="recent">Recently added</option>
            <option value="published">Publication year</option>
            <option value="title">Title A–Z</option>
          </select>
        </label>
        <label className="lib-check">
          <input type="checkbox" ref={selectPage} checked={all} disabled={!visible.length}
            onChange={e => toggle(visible.map(a => a.id), e.target.checked)} />Select page
        </label>
      </div>
      {selected.length > 0 && <div className="lib-selection" role="group" aria-label="Selected papers">
        <b>{selected.length} selected</b>
        <button className="btn sm" disabled={selected.length > 40} onClick={() => openAnalysis('matrix', selected)}><TableProperties />Compare</button>
        <button className="btn sm" disabled={selected.length > 40} onClick={() => openAnalysis('chat', selected)}><MessageSquareText />Ask papers</button>
        <button className="btn sm" disabled={selected.length > 40} onClick={() => openAnalysis('gaps', selected)}><Lightbulb />Find gaps</button>
        <button className="btn sm" onClick={() => share(selected)}><FolderPlus />Add to project</button>
        <button className="lib-icon" aria-label="Clear selection" title="Clear selection" onClick={() => setMarked([])}><X /></button>
        {selected.length > 40 && <span>Choose up to 40 papers for analysis.</span>}
      </div>}
      {!article && !sharing.length && feedback && createPortal(feedback, document.body)}
      {!visible.length ? (
        <section className="lib-empty">
          {(loading || busy) && !articles.length ? <><LoaderCircle className="lib-spin" /><h2>Loading papers…</h2></> :
            articles.length ? <>
              <FileSearch /><h2>No matching papers</h2>
              <button className="btn" onClick={() => { setScope('all'); setSearch('') }}>Clear filters</button>
            </> : <>
              <LibraryBig /><h2>Start your paper collection</h2>
              <p>Import PDFs or start a literature review. The library keeps a copy of each paper in this project.</p>
              <button className="btn" onClick={() => dispatch({ t: 'screen', screen: 'review' })}><BookOpen />Literature review</button>
            </>}
        </section>
      ) : <>
        <section className="lib-grid" aria-label="Papers" tabIndex={-1}>
          {visible.map(a => {
            const file = documentPath(a.file)
            const on = marked.includes(a.id)
            const authors = a.authors.length > 2 ? a.authors[0] + ' et al.' : a.authors.join(' & ')
            const source = a.venue || (a.origin === 'local' ? 'Imported PDF' : a.doi)
            return (
              <article key={a.id} className={'lib-card' + (on ? ' lib-selected' : '')}>
                <div className="lib-row">
                  <label className="lib-check"><input type="checkbox" checked={on} aria-label={'Select ' + a.title} onChange={e => toggle([a.id], e.target.checked)} /></label>
                  <Access article={a} />
                  <button className="lib-icon lib-star" aria-pressed={a.starred} disabled={blocked} title={a.starred ? 'Remove star' : 'Star this paper'}
                    aria-label={'Star ' + a.title} onClick={() => void perform('', () => update({ type: 'star', id: a.id, value: !a.starred }))}>
                    <Star fill={a.starred ? 'currentColor' : 'none'} />
                  </button>
                </div>
                <h2><button title={a.title} aria-haspopup="dialog" onClick={() => setDetail(a.id)}>{a.title}</button></h2>
                <div className="lib-byline">
                  {authors && <p title={a.authors.join(', ')}>{authors}</p>}
                  <p title={source}>{[a.year, source].filter(Boolean).join('  ·  ') || 'Publication details unavailable'}</p>
                </div>
                <div className="lib-foot">
                  {file ? <>
                    <button className="lib-open" onClick={() => openReader(a.id)}><BookOpen />Read paper<ArrowUpRight /></button>
                    <span>{/\.txt$/i.test(file) ? 'Repository text' : a.total ? (a.pages != null && a.pages !== a.total ? a.pages + '/' : '') + a.total + (a.total === 1 ? ' page' : ' pages') : 'PDF'}</span>
                  </> : recover(a)}
                  <button className="lib-icon" title="Paper details" aria-label={'Details for ' + a.title} onClick={() => setDetail(a.id)}><ChevronRight /></button>
                </div>
              </article>
            )
          })}
        </section>
        <footer className="lib-pager">
          <span role="status" className="num">{start + 1}–{start + visible.length} of {rows.length}</span>
          <nav aria-label="Library pagination">
            <button className="lib-icon" aria-label="Previous page" disabled={current === 1} onClick={() => go(current - 1)}><ChevronLeft /></button>
            {pageNumbers(current, total).map((n, i) => n === null ? <span key={'gap' + i}>…</span> :
              <button className="lib-icon" key={n} aria-label={'Page ' + n} aria-current={n === current ? 'page' : undefined} onClick={() => go(n)}>{n}</button>)}
            <button className="lib-icon" aria-label="Next page" disabled={current === total} onClick={() => go(current + 1)}><ChevronRight /></button>
          </nav>
          <select className="input" aria-label="Papers per page" value={size} onChange={e => {
            localStorage.setItem('library.pageSize', e.target.value)
            setSize(Number(e.target.value))
            go(1)
          }}>
            {[6, 12, 24].map(n => <option value={n} key={n}>{n} per page</option>)}
          </select>
        </footer>
      </>}
      {article && <Modal title="Paper details" close={() => setDetail('')}>
        <div className="lib-details">
          <Access article={article} />
          <h3>{article.title}</h3>
          {!!article.authors.length && <p>{article.authors.join(', ')}</p>}
          <p>{[article.venue, article.year].filter(Boolean).join(' · ')}</p>
          {article.doi && /^10\.\d+\/\S+$/.test(article.doi) &&
            <a href={'https://doi.org/' + article.doi.split('/').map(encodeURIComponent).join('/')} target="_blank" rel="noreferrer">{article.doi} <ExternalLink /></a>}
          <p>{article.origin === 'local' ? 'Imported' : 'Found online'} · Added {dateLabel(article.addedAt)}</p>
          {article.file && /\.pdf$/i.test(article.file) && article.total != null && article.pages != null &&
            <p>Text available on {article.pages} of {article.total} pages.</p>}
          {article.reason && !inScope(article, 'full') && <p className="lib-reason">{article.reason}</p>}
          <div className="lib-actions">
            {!!(article.abstract || documentPath(article.file)) && <button className="btn primary sm" onClick={() => { setDetail(''); openReader(article.id) }}><BookOpen />Read paper</button>}
            {documentPath(article.file) && <button className="btn sm" onClick={() => openFile(article)}><FileText />{fileLabel(article.file!)}</button>}
            {!inScope(article, 'full') && recover(article)}
            {!!(article.abstract || documentPath(article.file)) && <button className="btn sm" onClick={() => { setDetail(''); openAnalysis('chat', [article.id]) }}><MessageSquareText />Ask paper</button>}
            <button className="btn sm" onClick={() => share([article.id])}><FolderPlus />Add to project</button>
          </div>
          {feedback}
          {article.abstract && <><h4>Abstract</h4><p>{article.abstract}</p></>}
          {article.runs.some(r => r.projectId === project.id) && <h4>Runs and reading notes</h4>}
          {article.runs.filter(r => r.projectId === project.id).map(r => (
            <details key={r.id}><summary>{r.title}</summary><p>{r.notes || 'No reading notes saved in this run.'}</p></details>
          ))}
        </div>
      </Modal>}
      {sharing.length > 0 && <Modal title="Add to project" close={() => setSharing([])}>
        <div className="lib-details">
          <p>Reuse {sharing.length === 1 ? 'this paper' : 'these ' + sharing.length + ' papers'} in another project. The original collection stays intact.</p>
          {projects.length ? <>
            <select className="input" aria-label="Destination project" value={destination} onChange={e => setDestination(e.target.value)}>
              {!destination && <option value="">Already in every project</option>}
              {projects.map(p => <option key={p.id} value={p.id} disabled={articles.filter(a => sharing.includes(a.id)).every(a => a.projects.includes(p.id))}>{p.name}</option>)}
            </select>
            <button className="btn primary" disabled={!destination || blocked} onClick={() => void perform('Adding papers…', async () => {
              await update({ type: 'share', projectId: destination, ids: sharing })
              setSharing([])
              setMarked([])
              setNotice({ text: 'Added to ' + projects.find(p => p.id === destination)?.name + '.' })
            })}><FolderPlus />Add to project</button>
          </> : <p>Create another project using the project menu first.</p>}
          {feedback}
        </div>
      </Modal>}
    </div>
  )
}
