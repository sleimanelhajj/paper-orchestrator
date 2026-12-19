import { useEffect, useMemo, useState } from 'react'
import { BookOpenText, Network, NotebookPen, PencilLine, Trash2, X } from 'lucide-react'
import type { NoteSource, StudioNote } from '../../../shared/studio'
import { errorMessage, useResearch } from '../research'
import { useStore } from '../store'
import PaperReader from './PaperReader'
import PaperGraph from './PaperGraph'
import './notebook.css'

type Target = { articleId?: string; page?: number }
const kinds = { finding: 'Finding', hypothesis: 'Hypothesis', annotation: 'Annotation', idea: 'Idea' }
type Kind = keyof typeof kinds
const tabs = [['Reader', BookOpenText], ['Notebook', NotebookPen], ['Knowledge graph', Network]] as const
type Tab = typeof tabs[number][0]
type NotebookProps = Target & { initialTab?: Tab; readerKey?: number }

export default function Notebook(props: NotebookProps): JSX.Element {
  const { project } = useResearch()
  return <ProjectNotebook key={project.id} {...props} />
}

function ProjectNotebook({ articleId, page, initialTab, readerKey }: NotebookProps): JSX.Element {
  const { project, articles, loading } = useResearch()
  const { dispatch } = useStore()
  const [tab, setTab] = useState<Tab>(initialTab ?? (articleId ? 'Reader' : 'Notebook'))
  const [visitedGraph, setVisitedGraph] = useState(initialTab === 'Knowledge graph')
  const [target, setTarget] = useState<Target>({ articleId, page })
  const [notes, setNotes] = useState<StudioNote[]>([])
  const [fetching, setFetching] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const blank = (): StudioNote => ({ id: '', projectId: project.id, body: '', kind: 'finding', sources: [], createdAt: Date.now(), updatedAt: Date.now() })
  const [draft, setDraft] = useState<StudioNote>(blank)
  const byId = useMemo(() => new Map(articles.map(a => [a.id, a])), [articles])
  const focus = (target.articleId && byId.get(target.articleId)) || articles[0]
  const blocked = fetching || busy
  const show = (next: Tab): void => {
    setTab(next); setNotice('')
    if (next === 'Knowledge graph') {
      setVisitedGraph(true)
      dispatch({ t: 'screen', screen: 'graph' })
    } else if (initialTab === 'Knowledge graph') dispatch({ t: 'screen', screen: 'notebook' })
  }
  const read = (id: string, page?: number): void => { setTarget({ articleId: id, page }); show('Reader') }

  useEffect(() => {
    if (!articleId) return
    setTarget({ articleId, page }); setTab('Reader')
  }, [articleId, page, readerKey])

  useEffect(() => {
    if (initialTab === 'Knowledge graph') setVisitedGraph(true)
    setTab(previous => initialTab ?? (previous === 'Knowledge graph' ? 'Notebook' : previous))
  }, [initialTab])

  useEffect(() => {
    let live = true
    void window.api.studio.notes(project.id).then(items => {
      if (live) setNotes(items.filter(n => n.projectId === project.id).sort((a, b) => b.updatedAt - a.updatedAt))
    }).catch(e => { if (live) setError(errorMessage(e)) }).finally(() => { if (live) setFetching(false) })
    return () => { live = false }
  }, [project.id])

  const visible = useMemo(() => {
    const q = query.toLowerCase().trim()
    return notes.filter(n => (!filter || (n.kind ?? 'annotation') === filter) && (!q ||
      [n.body, ...n.sources.flatMap(s => [s.quote, byId.get(s.articleId)?.title])].join(' ').toLowerCase().includes(q)))
  }, [byId, query, filter, notes])

  const save = async (note: StudioNote): Promise<boolean> => {
    if (blocked || !note.body.trim()) return false
    setBusy(true); setError(''); setNotice('')
    try {
      const item = await window.api.studio.saveNote({ ...note, body: note.body.trim(), updatedAt: Date.now() })
      setNotes(prev => [item, ...prev.filter(n => n.id !== item.id)])
      setNotice('Saved to this project’s notebook.')
      return true
    } catch (e) { setError(errorMessage(e)); return false }
    finally { setBusy(false) }
  }

  const remove = async (id: string): Promise<void> => {
    if (blocked || !window.confirm('Delete this note and its highlights?')) return
    setBusy(true); setError(''); setNotice('')
    try {
      await window.api.studio.deleteNote(project.id, id)
      setNotes(prev => prev.filter(n => n.id !== id))
      if (draft.id === id) setDraft(blank())
    } catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }

  const addSource = (source: NoteSource): void => {
    show('Notebook')
    if (draft.sources.length >= 32) { setError('A note can link up to 32 sources.'); return }
    if (draft.sources.some(s => s.articleId === source.articleId && s.page === source.page && s.quote === source.quote)) return
    setDraft({ ...draft, kind: source.quote && !draft.body && !draft.sources.length ? 'annotation' : draft.kind, sources: [...draft.sources, source] })
  }
  const label = (source: NoteSource): string => (byId.get(source.articleId)?.title ?? 'Unavailable paper') + (source.page ? ' · p. ' + source.page : '')
  const edit = (note: StudioNote): void => {
    if ((draft.body || draft.sources.length) && !window.confirm('Replace the open draft with this note?')) return
    setDraft(note)
    setNotice('')
  }

  return <div className="page nb">
    <header className="nb-head">
      <h1>{tab === 'Knowledge graph' ? tab : 'Research notebook'}</h1>
      <div className="nb-tabs" role="group" aria-label="Notebook views">
        {tabs.map(([name, Icon]) => <button key={name} aria-pressed={tab === name} onClick={() => show(name)}>
          <Icon size={15} />{name}
        </button>)}
      </div>
    </header>
    {error && <p role="alert" className="alert">{error} <button className="link" onClick={() => setError('')}>Dismiss</button></p>}
    {notice && <p role="status" className="nb-saved">{notice}</p>}
    {tab === 'Notebook' ? <div className="nb-grid">
      <section className="nb-notes">
        <div className="nb-row">
          <input className="input" type="search" aria-label="Search notes" placeholder="Search notes, quotes and papers" value={query} onChange={e => setQuery(e.target.value)} />
          <select className="input" aria-label="Filter by note type" value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">All types</option>
            {Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {fetching ? <p role="status">Loading notes…</p> : !visible.length ? <div className="card empty">
          <NotebookPen size={26} />
          <h3>{notes.length ? 'No matching notes' : 'Your first note'}</h3>
          <p>{notes.length ? 'Try another search or note type.' : 'Record a finding here or highlight a passage in the reader.'}</p>
          {!notes.length && articles.length > 0 && <button className="btn" onClick={() => show('Reader')}>Open reader</button>}
        </div> : visible.map(n => <article className="card nb-note" key={n.id}>
          <header className="nb-row">
            <b>{kinds[n.kind ?? 'annotation']}</b>
            <time>{new Date(n.updatedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</time>
            <button className="desk-icon" aria-label="Edit note" disabled={blocked} onClick={() => edit(n)}><PencilLine /></button>
            <button className="desk-icon" aria-label="Delete note" disabled={blocked} onClick={() => void remove(n.id)}><Trash2 /></button>
          </header>
          <p>{n.body}</p>
          {n.sources.map((s, i) => <div key={i} className="nb-source">
            {s.quote && <blockquote>{s.quote}</blockquote>}
            <button className="link" disabled={!byId.has(s.articleId)} onClick={() => read(s.articleId, s.page)}>{n.sources.length > 1 && '[' + (i + 1) + '] '}{label(s)}</button>
          </div>)}
        </article>)}
      </section>
      <form className="card nb-editor" onSubmit={e => {
        e.preventDefault()
        void save(draft).then(saved => { if (saved) { setDraft(blank()); setQuery(''); setFilter('') } })
      }}>
        <h2>{draft.id ? 'Edit note' : 'New note'}</h2>
        <fieldset disabled={busy}>
          <select aria-label="Note type" className="input" value={draft.kind ?? 'annotation'} onChange={e => setDraft({ ...draft, kind: e.target.value as Kind })}>
            {Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <textarea className="input" aria-label="Note" maxLength={50000} placeholder="What did you find?" value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} />
          <label>Linked sources</label>
          {draft.sources.map((s, i) => <div key={i} className="nb-row nb-linked">
            <div><b>{label(s)}</b>{s.quote && <blockquote title={s.quote}>{s.quote}</blockquote>}</div>
            <button className="desk-icon" type="button" aria-label="Unlink source" onClick={() => setDraft({ ...draft, sources: draft.sources.filter((_, j) => i !== j) })}><X /></button>
          </div>)}
          <select aria-label="Link a paper" className="input" disabled={!articles.length || draft.sources.length >= 32} value=""
            onChange={e => addSource({ articleId: e.target.value })}>
            <option value="" disabled>{articles.length ? 'Link a paper…' : 'No papers in this project'}</option>
            {articles.map(a => <option value={a.id} key={a.id}>{a.title}</option>)}
          </select>
          <div className="nb-row">
            <button className="btn primary" disabled={blocked || !draft.body.trim()}>{draft.id ? 'Save changes' : 'Save note'}</button>
            {draft.id && <button type="button" className="btn ghost" onClick={() => setDraft(blank())}>Cancel</button>}
          </div>
        </fieldset>
      </form>
    </div> : loading ? <p role="status">Loading papers…</p> : tab === 'Knowledge graph' ? null : !focus ? <div className="card empty">
      <h3>No papers in this project</h3>
      <p>Add a paper to start reading and exploring connections.</p>
      <button className="btn primary" onClick={() => dispatch({ t: 'screen', screen: 'library' })}>Open Library</button>
    </div> : <>
      {tab === 'Reader' && <select className="input nb-choose" aria-label="Choose paper" value={focus.id} onChange={e => setTarget({ articleId: e.target.value })}>
        {articles.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}
      </select>}
      {tab === 'Reader' && <PaperReader key={focus.id + ':' + target.page + ':' + readerKey} article={focus} page={target.page} notes={notes} blocked={blocked}
        annotate={addSource} save={(body, sources) => save({ ...blank(), body, sources, kind: 'annotation' })} open={read} />}
    </>}
    {visitedGraph && !loading && <div hidden={tab !== 'Knowledge graph'}>
      <PaperGraph initialPaper={focus?.id} visible={tab === 'Knowledge graph'} />
    </div>}
  </div>
}
