import { useEffect, useState } from 'react'
import type { LibraryItem } from '../../../shared/ipc'
import { Icon, Page } from './ui'
import { useStore } from '../store'

export default function Library(): JSX.Element {
  const { state, dispatch } = useStore()
  const [entries, setEntries] = useState<LibraryItem[]>()
  const [query, setQuery] = useState('')
  const [err, setErr] = useState('')
  const [refresh, setRefresh] = useState(0)
  const completed = Object.values(state.runs).filter(r => r.done).length
  useEffect(() => {
    let alive = true
    setErr('')
    void window.api.listLibrary().then(items => { if (alive) setEntries(items) })
      .catch(() => { if (alive) setErr('Could not load saved papers. Check the folders in Runs.') })
    return () => { alive = false }
  }, [refresh, completed])
  const items = entries?.filter(item => (item.title + ' ' + item.run).toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <Page title="Library" lead="Find articles and attached PDFs by title or run. Each copy stays in its run folder."
      actions={<button className="btn" onClick={() => setRefresh(refresh + 1)}>Refresh</button>}>
      {err && <p className="alert" role="alert">{err}</p>}
      {!entries && !err && <p role="status">Finding papers…</p>}
      {entries?.length === 0 && <div className="card card-pad library-empty">
        <h2>Your first paper will appear here</h2>
        <p>Start a review or a paper with PDF downloads enabled, or attach your own PDFs using Add PDFs.</p>
        <button className="btn primary" onClick={() => dispatch({ t: 'screen', screen: 'review' })}>Literature review <Icon name="arrow" /></button>
      </div>}
      {!!entries?.length && <><input className="input" type="search" placeholder="Search by paper or run title" aria-label="Search library" value={query} onChange={e => setQuery(e.target.value)} />
        <div className="card library-list">
          {!items?.length && <div className="card-pad">No matches. <button className="link" onClick={() => setQuery('')}>Clear search</button></div>}
          {items?.map(item => <div key={item.file} className="library-item">
            <Icon name="file" />
            <div><h3>{item.title}</h3><p>{item.origin === 'local' ? 'Attached' : 'Downloaded'} · {item.label}</p>
              <small title={item.run}>{item.run}</small></div>
            <button className="btn sm" title={item.file} onClick={() => void window.api.openPath(item.file).catch(() => setErr('Could not open the article. Refresh to check for moved files.'))}>{item.file.endsWith('.txt') ? 'Open text' : 'Open PDF'}</button>
          </div>)}
        </div></>}
    </Page>
  )
}
