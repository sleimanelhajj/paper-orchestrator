import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { LibraryBig, Search, X } from 'lucide-react'
import type { ReviewSources } from '../../../shared/ipc'
import type { Article } from '../../../shared/research'
import { useResearch } from '../research'
import { documentPath, searchArticles, sortedArticles } from './library-model'
import { Icon } from './ui'
import IndexPicker from './IndexPicker'
import './source-picker.css'

function reusable(article: Article): article is Article & { file: string } {
  return (article.access === 'Full text' || article.access === 'Partial text') &&
    /\.pdf$/i.test(documentPath(article.file) ?? '')
}

function LibraryPicker({ papers, files, max, add, close }: {
  papers: Article[]; files: string[]; max: number; add: (files: string[]) => void; close: () => void
}): JSX.Element {
  const { project } = useResearch()
  const modal = useRef<HTMLDialogElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const [limit, setLimit] = useState(60)
  const list = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => sortedArticles(searchArticles(papers, project.id, query), 'all', 'recent').filter(reusable), [papers, project.id, query])
  const remaining = max - files.length
  const selected = chosen.filter(file => !files.includes(file) && papers.some(p => p.file === file))
  const full = selected.length >= remaining

  useLayoutEffect(() => {
    const dialog = modal.current!
    dialog.showModal()
    search.current?.focus()
    return () => dialog.close()
  }, [])

  return (
    <dialog className="source-picker" ref={modal} aria-label="Choose library PDFs" onCancel={close}>
      <header>
        <div><h2>Choose library PDFs</h2><p>{project.name} · {papers.length} {papers.length === 1 ? 'paper' : 'papers'}</p></div>
        <button type="button" className="btn sm ghost" aria-label="Close picker" onClick={close}><X size={17} /></button>
      </header>
      <label className="source-find"><Search size={16} />
        <input className="input" type="search" aria-label="Search project PDFs" ref={search} value={query}
          placeholder="Search by title, author, DOI or run" onChange={e => {
            setQuery(e.target.value)
            setLimit(60)
            list.current?.scrollTo(0, 0)
          }} />
      </label>
      <div className="source-options" ref={list}>
        {rows.slice(0, limit).map(p => {
          const attached = files.includes(p.file)
          const checked = selected.includes(p.file)
          return <label key={p.id}>
            <input type="checkbox" aria-label={'Select ' + p.title} checked={attached || checked}
              disabled={attached || (full && !checked)}
              onChange={e => setChosen(e.target.checked ? [...selected, p.file] : selected.filter(f => f !== p.file))} />
            <span><b>{p.title}</b>
              <small>{[attached ? 'Already attached' : '', p.access, p.year, p.authors[0], p.venue].filter(Boolean).join(' · ')}</small>
            </span>
          </label>
        })}
        {!rows.length && <p>No matching PDFs. <button type="button" className="link" onClick={() => setQuery('')}>Clear search</button></p>}
        {rows.length > limit && <button type="button" className="btn sm" onClick={() => setLimit(limit + 60)}>Show more</button>}
      </div>
      <footer>
        <span role="status">{selected.length} selected{Number.isFinite(max) && ' · ' + (remaining - selected.length) + ' slots left'}</span>
        <button className="btn" type="button" onClick={close}>Cancel</button>
        <button className="btn primary" type="button" disabled={!selected.length || selected.length > remaining}
          onClick={() => { add(selected); close() }}>Add selected</button>
      </footer>
    </dialog>
  )
}

export default function SourceControls({ value, onChange, limit }: {
  value: ReviewSources; onChange: (next: ReviewSources) => void; limit?: number
}): JSX.Element {
  const [error, setError] = useState('')
  const [choosing, setChoosing] = useState(false)
  const { articles, workspace } = useResearch()
  const review = limit !== undefined
  const [paths, setPaths] = useState(() => value.pdfFolders?.join('\n') ?? '')
  const folders = value.pdfFolders ?? []
  const changePaths = (raw: string): void => {
    setPaths(raw)
    const pdfFolders = [...new Set(raw.split(/\r?\n|;(?=\s*"?[a-z]:[\\/])/i)
      .map(p => p.trim().replace(/^"|"$/g, '')).filter(Boolean))]
    onChange({ ...value, pdfFolders })
    setError('')
  }
  const browse = async (): Promise<void> => {
    try {
      const picked = await window.api.pickPdfFolders()
      if (picked.length) changePaths([...new Set([...folders, ...picked])].join('\n'))
    } catch { setError('Could not open the folder picker.') }
  }
  const papers = useMemo(() => articles.filter(reusable), [articles])
  const totalPdfs = useMemo(() => review ? workspace.articles.filter(reusable).length : 0, [review, workspace.articles])
  const files = value.localPdfs ?? []
  const max = review ? Infinity : 20
  const full = review && files.length >= limit
  const localOnly = full || !!value.localOnly
  const append = (paths: string[]): void => {
    const next = [...new Set([...files, ...paths])]
    if (next.length > max) return setError('Choose up to ' + max + ' PDF files for this run.')
    setError('')
    onChange({ ...value, localPdfs: next })
  }
  const add = async (): Promise<void> => {
    setError('')
    try {
      append(await window.api.pickPdfs())
    } catch { setError('Could not open the PDF picker.') }
  }
  return (
    <section className="sources" aria-label="Paper sources">
      <h3>Paper sources</h3>
      {review && <>
        <label htmlFor="pdf-folders" className="pdf-label">PDF folders</label>
        <textarea id="pdf-folders" className="input pdf-paths" spellCheck={false} rows={2}
          value={paths} onChange={e => changePaths(e.target.value)} placeholder="Type or paste one folder path per line" />
        <div className="attach-row">
          <button type="button" className="btn sm" onClick={() => void browse()}><Icon name="folder" />Add folders</button>
          {!!folders.length && <button type="button" className="link" onClick={() => changePaths('')}>Clear folders</button>}
        </div>
        {!!folders.length && <div className="pdf-list">{folders.map(folder =>
          <div className="attached" key={folder}><span title={folder}>{folder.replace(/[\\/]+$/, '').split(/[\\/]/).slice(-2).join(' / ') || folder}</span>
            <button type="button" className="link" aria-label={'Remove ' + folder}
              onClick={() => changePaths(folders.filter(p => p !== folder).join('\n'))}>Remove</button>
          </div>)}</div>}
        <p className="hint">Includes subfolders. Only selected papers go to your AI provider.</p>
        <label htmlFor="pdf-library" className="pdf-label">Find relevant Library PDFs</label>
        <select id="pdf-library" className="input" value={value.libraryScope ?? ''}
          onChange={e => onChange({ ...value, libraryScope: (e.target.value || undefined) as ReviewSources['libraryScope'] })}>
          <option value="">Off</option>
          <option value="project">This project ({papers.length})</option>
          <option value="all">All projects ({totalPdfs})</option>
        </select>
        <label className="option-line"><input type="checkbox" checked={localOnly} disabled={full}
          onChange={e => onChange({ ...value, localOnly: e.target.checked })} />Use local PDFs only</label>
        <p className="hint">{localOnly
          ? files.length || folders.length || value.libraryScope ? 'Skips web searches. Your provider still analyzes selected PDFs.' : 'Add PDFs, folders or a Library collection to start.'
          : 'Local matches can fill half the remaining places. The rest are reserved for web results.'}</p>
      </>}
      {!localOnly && <>
        {files.length < max && <IndexPicker value={value.indexes} onChange={indexes => onChange({ ...value, indexes })} />}
        <label className="option-line">
          <input type="checkbox" checked={!!value.downloadPdfs} onChange={e => onChange({ ...value, downloadPdfs: e.target.checked })} />
          Download and analyze open papers
        </label>
        <p className="hint">{value.downloadPdfs
          ? 'Saves open PDFs or repository text in Library. Reading articles uses additional AI calls.'
          : 'Web searches use abstracts only. Attached PDFs are still analyzed.'}</p>
        <label className="option-line">
          <input type="checkbox" checked={!!value.openAccessOnly} onChange={e => onChange({ ...value, openAccessOnly: e.target.checked })} />
          Only open-access web results
        </label>
      </>}
      <div className="attach-row">
        <button className="btn sm" type="button" onClick={() => void add()} disabled={files.length >= max}><Icon name="plus" />Add PDFs</button>
        {!!papers.length && <button className="btn sm" type="button" aria-haspopup="dialog" disabled={files.length >= max}
          onClick={() => { setError(''); setChoosing(true) }}><LibraryBig size={15} />From library</button>}
        <span className="hint">{files.length ? files.length + ' attached' : 'Optional · up to 75 MB each'}</span>
      </div>
      {choosing && <LibraryPicker papers={papers} files={files} max={max} add={append} close={() => setChoosing(false)} />}
      <div className="pdf-list">{files.map(file => <div key={file} className="attached">
        <Icon name="file" /><span title={file}>{file.split(/[\\/]/).pop()}</span>
        <button type="button" className="link" onClick={() => { setError(''); onChange({ ...value, localPdfs: files.filter(f => f !== file) }) }}>Remove</button>
      </div>)}</div>
      {!!files.length && <p className="hint">{review
        ? files.length > limit ? 'Attachments exceed the limit. All PDFs will be ranked by relevance.' : 'Attachments take priority over automatic matches.'
        : 'Attached papers count toward the source limit and are included regardless of web filters. Only add files you can share with your provider.'}</p>}
      {(files.length > max || error) && <p className="alert" role="alert">{files.length > max ? 'Remove extra PDFs or raise the source limit.' : error}</p>}
    </section>
  )
}
