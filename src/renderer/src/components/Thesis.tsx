import { useEffect, useState } from 'react'
import { ArrowUpRight, BookOpenText, ExternalLink, FileText, FolderOpen, GraduationCap, Link2, NotebookPen, Sparkles, Square } from 'lucide-react'
import { isReviewTitle, lau, milestones, missingChapters, thesisChapters, thesisFields, type ThesisAction, type ThesisDetails, type ThesisState } from '../../../shared/thesis'
import { available, chooseProvider } from '../../../shared/providers'
import type { RunSummary } from '../../../shared/ipc'
import { waitForChapters } from './writer-model'
import { WritingFindings } from './WritingFindings'
import type { Chapter, WritingCheck } from '../../../shared/studio'
import { DEFAULT_PROJECT } from '../../../shared/research'
import { errorMessage, useResearch } from '../research'
import { useStore } from '../store'
import { EditableTitle, RunTitle } from './EditableTitle'
import { Page } from './ui'
import './thesis.css'

type Exported = Awaited<ReturnType<typeof window.api.studio.exportThesis>>
export default function Thesis(): JSX.Element {
  const { project, workspace } = useResearch()
  const { state, dispatch } = useStore()
  const [record, setRecord] = useState<ThesisState>()
  const [chapters, setChapters] = useState<Chapter[]>()
  const [reviews, setReviews] = useState<RunSummary[]>([])
  const [report, setReport] = useState<WritingCheck>()
  const [checking, checkingNow] = useState(false)
  const [chosen, select] = useState('')
  const [propose, setPropose] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [exported, setExported] = useState<Exported>(null)
  const [details, setDetails] = useState<ThesisDetails>({})
  const done = Object.values(state.runs).filter(r=>r.done).length
  const provider = chooseProvider(state.tools,state.settings?.provider)
  const connected = available(state.tools,provider)
  useEffect(() => {
    if (state.screen !== 'thesis') return
    let alive = true
    setChapters(undefined)
    void waitForChapters(project.id).then(()=>Promise.all([
      window.api.studio.thesis(project.id), window.api.studio.chapters(project.id), window.api.studio.lastThesisCheck(project.id)
    ])).then(([saved, list, last]) => {
      if (!alive) return
      setRecord(saved); setChapters(list); setDetails(saved.details ?? {})
      setReport(current => (current?.createdAt ?? 0) > (last?.createdAt ?? 0) ? current : last)
      select(current => list.find(c=>c.reviewRunId)?.reviewRunId ?? current)
    }).catch(e => { if (alive) setError(errorMessage(e)) })
    return () => { alive = false }
  }, [project.id,state.screen])
  useEffect(() => {
    let alive=true
    void window.api.listRuns().then(list=>{
      if(alive) setReviews(list.filter(r=>r.kind==='review' && r.status==='done'))
    }).catch(e=>{if(alive)setError(errorMessage(e))})
    return ()=>{ alive=false }
  },[project.id,done])
  const saveDetails = async (values:ThesisDetails) => {
    setDetails(values)
    await window.api.studio.thesis(project.id,{type:'details',details:values})
  }
  const change = async (action: ThesisAction) => {
    setBusy(true); setError('')
    try { setRecord(await window.api.studio.thesis(project.id, action)) }
    catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }
  const check = async () => {
    checkingNow(true); setError('')
    try {
      await saveDetails(details)
      await waitForChapters(project.id)
      setReport(await window.api.studio.checkWriting(project.id,provider))
      setChapters(await window.api.studio.chapters(project.id))
    } catch(e) { setError(errorMessage(e)) }
    finally { checkingNow(false) }
  }
  const doExport = async () => {
    setBusy(true); setError(''); setExported(null)
    try {
      await saveDetails(details)
      setExported(await window.api.studio.exportThesis(project.id))
    } catch(e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }
  const title = details.title?.trim() || project.name
  const start = (target: 'writer' | 'review', reviewId?:string) => dispatch({ t:'fromThesis', request:{
    projectId:project.id,target,reviewId,propose:!!reviewId && propose && connected,thesisTitle:title
  } })
  const missing = missingChapters(chapters?.map(c=>c.reviewRunId ? 'Literature review':c.title) ?? [])
  const count = record?.checked.length ?? 0
  const file = record?.file
  const selected = reviews.find(r=>r.runId===chosen)
  const here = (r:RunSummary)=>(r.projectId ?? DEFAULT_PROJECT)===project.id
  const linked = chapters?.find(c=>c.reviewRunId || isReviewTitle(c.title))
  const words = (s:string)=>s.match(/\S+/g)?.length ?? 0
  const hasText = chapters?.some(c=>c.body.trim())
  const claims = workspace.claims.filter(c=>c.runId===chosen)
  const cited = new Set(claims.flatMap(c=>c.ids)).size
  const openFile = (path:string) => void window.api.openPath(path).catch(()=>setError('Could not open this document. Check its location.'))
  return <Page title="LAU master’s thesis" lead="Lebanese American University · Draft chapters and export a formatted Word copy."
    actions={<button className="btn primary" disabled={!file || !hasText || busy} onClick={()=>void doExport()}>
      <FileText size={16}/>Export LAU Word</button>}>
    {error && <p role="alert" className="alert">{error}</p>}
    {exported && <section role="status" className="card thesis-saved">
      <button className="link" onClick={()=>openFile(exported.file)}>Open exported thesis <ExternalLink size={14}/></button>
      <span>{exported.references} references · Update the table of contents in Word when prompted. Check the forms and signatures.</span>
      {exported.warnings.map(w=><small key={w}>{w}</small>)}
    </section>}
    <div className="thesis-grid">
      <div className="thesis-start">
        <section className="card">
          <h2><GraduationCap/>Official Word template</h2>
          <p>Link a fresh template from LAU Libraries. Export fills a new copy with your chapters and references, keeping the original forms and Word styles.</p>
          <div className="thesis-actions">
            <a className="btn" href={lau.template} target="_blank" rel="noreferrer"><FileText size={16}/>Get Word template <ArrowUpRight size={14}/></a>
            <a className="link" href={lau.example} target="_blank" rel="noreferrer">Preview PDF</a>
          </div>
          <div className="thesis-link">
            {file && <><span title={file}>{file.split(/[\\/]/).at(-1)}</span>
              <button className="btn sm" onClick={()=>openFile(file)}><FolderOpen size={14}/>Open file</button></>}
            <button className={file ? 'link' : 'btn sm primary'} disabled={busy || !record} onClick={() => void change({ type: 'link' })}>
              {!file && <Link2 size={14}/>}{file ? 'Change file' : 'Link Word file'}</button>
            {file && <button className="link" disabled={busy} onClick={() => void change({ type: 'unlink' })}>Unlink</button>}
          </div>
          {record && <><div className="thesis-title"><small>Thesis title</small>
            <EditableTitle value={title} limit={500} label="thesis" save={next=>saveDetails({...details,title:next})}/></div>
            <details className="thesis-fields"><summary>Title page, abstract and optional pages</summary>
              <p className="hint">These fields stay on your computer. Leave any unfinished fields for Word.</p>
              {(Object.keys(thesisFields) as (keyof ThesisDetails)[]).filter(k=>k!=='title').map(k=>{
                const props={className:'input',value:details[k]??'',onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>
                  setDetails({...details,[k]:e.target.value}),onBlur:()=>void saveDetails(details).catch(e=>setError(errorMessage(e)))}
                return <label key={k}>{thesisFields[k]}
                  {['abstract','dedication','acknowledgment'].includes(k) ? <textarea rows={4} maxLength={12000} {...props}/> :
                    <input {...props} placeholder={k==='degree'?'Master of Science in …':undefined} maxLength={500}/>}</label>
              })}
            </details></>}
          {!hasText && <p className="hint">Add chapter text or use a saved review to enable export.</p>}
        </section>
        <section className="card">
          <h2><NotebookPen/>Draft in Manuscript</h2>
          <p>{chapters?.length ? 'Select a chapter to edit its title or text. Use ## for a section and ### for a subsection.' : 'Create an editable outline or start with a saved review.'}</p>
          <ol>{chapters?.length ? chapters.map((c,i)=><li key={c.id}>
            <span>{i+1}</span><button className="link" onClick={()=>dispatch({t:'fromThesis',request:{projectId:project.id,target:'writer',chapterId:c.id}})}>{c.title}</button>
            <small>{words(c.body).toLocaleString()} words</small></li>) :
            thesisChapters.map((item,i)=><li key={item}><span>{i+1}</span>{item}</li>)}</ol>
          <div className="thesis-actions">
            {missing.length > 0 && <button className="btn" disabled={!chapters} onClick={() => start('writer')}>
              {chapters?.length ? 'Add missing chapters' : 'Create outline'}</button>}
            <button className="link" onClick={() => dispatch({t:'screen',screen:'writer'})}>Open manuscript</button>
          </div>
        </section>
      </div>
      <div className="thesis-start">
        <section className="card thesis-check">
          <h2><Sparkles/>AI thesis check</h2>
          <p>Check whether your question, methods, findings and conclusions fit together. Get suggested changes by chapter.</p>
          <div className="thesis-actions">
            {checking ? <><span role="status">Reviewing chapters… You can switch tabs.</span>
              <button className="btn sm" onClick={()=>void window.api.studio.cancel(project.id)}><Square size={12}/>Stop</button></> :
              <button className="btn primary" disabled={!hasText || !connected || busy || !record} onClick={()=>void check()}>
                <Sparkles size={15}/>{report ? 'Check thesis again' : 'Check thesis with AI'}</button>}
            {!connected && <button className="link" onClick={()=>dispatch({t:'screen',screen:'setup'})}>Connect AI in Setup</button>}
          </div>
          <p className="hint">{!chapters ? 'Opening manuscript…' : !hasText ? 'Add chapter text in Manuscript or use a saved review to get started.' :
            (provider==='chatgpt'?'ChatGPT':'Claude')+' receives the title, saved chapter text and selected linked passages. Long chapters may be sampled.'}</p>
          {report && chapters && <WritingFindings report={report} title={title} chapters={chapters} onChoose={issue=>
            dispatch({t:'fromThesis',request:{projectId:project.id,target:'writer',chapterId:issue.chapterId,
              instruction:issue.suggestion,quote:issue.quote}})}/>}
        </section>
        <section className="card thesis-reuse">
          <h2><BookOpenText/>Literature review</h2>
          <p>Reuse a completed review with its citations and source passages. The original run stays unchanged.</p>
          {reviews.length>0 && <>
            <label>Saved literature review
              <select aria-label="Saved literature review" className="input" value={chosen} onChange={e=>select(e.target.value)}>
                <option value="">Choose a review…</option>
                {[true,false].map(current=>{
                  const list=reviews.filter(r=>here(r)===current)
                  return list.length>0 && <optgroup key={String(current)} label={current?'This project':'Other projects'}>
                    {list.map(r=><option key={r.runId} value={r.runId}>{state.runTitles?.[r.runId] ?? r.title} · {new Date(r.startedAt).toLocaleDateString()}</option>)}
                  </optgroup>
                })}
              </select></label>
            {selected && <div className="thesis-picked">
              <RunTitle id={chosen} value={selected.title}/>
              <p className="hint">{workspace.projects.find(p=>p.id===(selected.projectId??DEFAULT_PROJECT))?.name} · {claims.length} {claims.length===1?'paragraph':'paragraphs'} · {cited} cited {cited===1?'paper':'papers'}</p>
              {claims[0] && <p>{claims[0].text.slice(0,210)}{claims[0].text.length>210?'…':''}</p>}
              {selected.reviewPath && <button className="link" onClick={()=>openFile(selected.reviewPath!)}>Open report <ExternalLink size={13}/></button>}
            </div>}
            {selected && <><p className="hint">{here(selected)?'':'Cited papers will be added to this project. '}
              {linked?.body.trim()?'Replacing this chapter saves the previous draft in Versions. ':'The review fills the Literature review chapter. '}Missing outline chapters are added.</p>
              <label className="review-context"><input type="checkbox" checked={propose && connected} disabled={!connected}
                onChange={e=>setPropose(e.target.checked)}/>Also draft the introduction, discussion and conclusion with AI</label>
              <p className="hint">{!connected?'Connect an account in Setup to request drafts.':propose?
                (provider==='chatgpt'?'ChatGPT':'Claude')+' receives the thesis title, review context, excerpts and project notes. Compare each proposal before applying it.':
                'Only empty chapters get proposals. Supply your own methods and results.'}</p>
              <button className="btn primary" disabled={!chapters || busy} onClick={()=>start('writer',chosen)}>Use review in thesis</button></>}
          </>}
          <button className="link thesis-review" onClick={() => start('review')}><BookOpenText size={16}/>Write literature review chapter</button>
        </section>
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
          <a className="link" target="_blank" rel="noreferrer" href={lau.support}>LAU Libraries</a>
        </div>
      </section>
      </div>
    </div>
  </Page>
}
