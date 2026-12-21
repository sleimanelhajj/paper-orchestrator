import { useEffect, useState } from 'react'
import { ArrowUpRight, BookOpenText, Check, ExternalLink, FileText, FolderOpen, GraduationCap, Link2, NotebookPen } from 'lucide-react'
import { lau, milestones, missingChapters, thesisChapters, type ThesisAction, type ThesisState } from '../../../shared/thesis'
import { errorMessage, useResearch } from '../research'
import { useStore } from '../store'
import { Page } from './ui'
import './thesis.css'

export default function Thesis(): JSX.Element {
  const { project } = useResearch()
  const { dispatch } = useStore()
  const [record, setRecord] = useState<ThesisState>()
  const [titles, setTitles] = useState<string[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    void Promise.all([window.api.studio.thesis(project.id), window.api.studio.chapters(project.id)]).then(([state, chapters]) => {
      if (alive) { setRecord(state); setTitles(chapters.map(c => c.title)) }
    }).catch(e => { if (alive) setError(errorMessage(e)) })
    return () => { alive = false }
  }, [project.id])
  async function change(action: ThesisAction) {
    setBusy(true)
    setError('')
    try { setRecord(await window.api.studio.thesis(project.id, action)) }
    catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }
  const start = (target: 'writer' | 'review') => dispatch({ t: 'fromThesis', request: { projectId: project.id, target } })
  const missing = missingChapters(titles ?? [])
  const count = record?.checked.length ?? 0
  const file = record?.file
  return <Page title="LAU master’s thesis" lead="Lebanese American University · Prepare your chapters and track submission requirements."
    actions={<a className="btn" href={lau.support} target="_blank" rel="noreferrer">LAU Libraries <ExternalLink size={15}/></a>}>
    {error && <p role="alert" className="alert">{error}</p>}
    <div className="thesis-grid">
      <div className="thesis-start">
        <section className="card">
          <h2><GraduationCap/>Official Word template</h2>
          <p>Get the template from LAU Libraries. Save a working copy, then link it to this project.</p>
          <div className="thesis-actions">
            <a className="btn primary" href={lau.template} target="_blank" rel="noreferrer"><FileText size={16}/>Get Word template <ArrowUpRight size={14}/></a>
            <a className="link" href={lau.example} target="_blank" rel="noreferrer">Preview PDF</a>
          </div>
          <div className="thesis-link">
            {file && <><span title={file}>{file.split(/[\\/]/).at(-1)}</span>
              <button className="btn sm" onClick={() => void window.api.openPath(file).catch(() =>
                setError('Could not open the document. If you moved it, link the Word file again.'))}><FolderOpen size={14}/>Open file</button></>}
            <button className={file ? 'link' : 'btn sm'} disabled={busy || !record} onClick={() => void change({ type: 'link' })}>
              {!file && <Link2 size={14}/>}{file ? 'Change file' : 'Link Word file'}</button>
            {file && <button className="link" disabled={busy} onClick={() => void change({ type: 'unlink' })}>Unlink</button>}
          </div>
          <p className="hint">The link stays on this computer. Copy reviewed text into Word yourself to preserve the forms and layout.</p>
        </section>
        <section className="card">
          <h2><NotebookPen/>Draft in Manuscript</h2>
          <p>Start with a suggested outline. Rename chapters to match your program and advisor’s guidance.</p>
          <ol>{thesisChapters.map((item,i) => <li key={item}><span>{i+1}</span>{item}
            {titles && !missing.includes(item) && <Check className="thesis-tick" aria-label="Already in manuscript"/>}</li>)}</ol>
          <div className="thesis-actions">
            {missing.length > 0 && <button className="btn" disabled={!titles} onClick={() => start('writer')}>
              {titles?.length ? 'Add missing chapters' : 'Create outline'}</button>}
            <button className="link" onClick={() => dispatch({t:'screen',screen:'writer'})}>Open manuscript</button>
          </div>
          {!!titles?.length && !!missing.length && <p className="hint">Appends {missing.length} missing titles. Existing chapters stay intact.</p>}
          <button className="link thesis-review" onClick={() => start('review')}><BookOpenText size={16}/>Write literature review chapter</button>
        </section>
      </div>
      <section className="card thesis-list">
        <header><h2>Submission checklist</h2><strong>{count} of {milestones.length}</strong></header>
        <progress value={count} max={milestones.length} aria-label="Checklist progress"/>
        <p className="hint">Check items as you verify them. Progress is saved in {project.name}.</p>
        {milestones.map(([key, label, hint]) => <label key={key}>
          <input type="checkbox" aria-label={label} disabled={busy || !record} checked={!!record?.checked.includes(key)}
            onChange={e => void change({ type: 'check', key, checked: e.target.checked })}/>
          <span><b>{label}</b><small>{hint}</small></span>
        </label>)}
        <div className="thesis-actions">
          <a className="link" target="_blank" rel="noreferrer" href={lau.formatting}>Formatting guide</a>
          <a className="link" target="_blank" rel="noreferrer" href={lau.numbering}>Page numbering</a>
          <a className="link" target="_blank" rel="noreferrer" href={lau.rules}>Master’s guidelines</a>
        </div>
      </section>
    </div>
  </Page>
}
