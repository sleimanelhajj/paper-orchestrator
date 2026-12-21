import { useState } from 'react'
import { FolderPlus, Folders, RefreshCw, Unlink } from 'lucide-react'
import type { Article, PaperFolder } from '../../../shared/research'
import { errorMessage, useResearch } from '../research'

export function folderSelection(folders: PaperFolder[], papers: Article[]): string[] {
  const available = new Set(papers.filter(a => a.file || a.abstract?.trim()).map(a => a.id))
  return [...new Set(folders.flatMap(f => f.ids).filter(id => available.has(id)))]
}

export function FolderLinks({ disabled, onChoose }: { disabled: boolean; onChoose: (ids: string[]) => void }) {
  const { project, articles, scanning, busy, update } = useResearch()
  const [error, fail] = useState('')
  const [input, showInput] = useState(false)
  const [paths, setPaths] = useState('')
  const folders = project.paperFolders ?? []
  const ids = folderSelection(folders, articles)
  const blocked = disabled || !!scanning || busy
  const run = async (paths?: string[]) => {
    fail('')
    try {
      const chosen = paths ?? await window.api.pickPdfFolders()
      if (!chosen.length) return
      await update({ type:'linkFolders', projectId:project.id, paths:chosen }, next => {
        const links = next.projects.find(p=>p.id===project.id)?.paperFolders ?? []
        onChoose(folderSelection(links,next.articles.filter(a=>a.projects.includes(project.id))))
      })
      showInput(false); setPaths('')
    } catch (e) { fail(errorMessage(e)) }
  }
  const parsed = paths.split(/\r?\n/).map(p=>p.trim().replace(/^"|"$/g,'')).filter(Boolean)
  const batches = (items:string[]) => Array.from({length:Math.ceil(items.length / 40)},(_,i) =>
    <button className="btn sm" key={i} disabled={blocked} onClick={()=>onChoose(items.slice(i*40,(i+1)*40))}>
      {items.length<=40 ? 'Select '+items.length : 'Select '+(1+i*40)+'–'+Math.min(items.length,(i+1)*40)}</button>)
  return <section className="card ri-folders" aria-label="Linked PDF folders">
    <div className="ri-folder-row">
      <Folders size={18}/><div><b>{folders.length ? 'Linked folders ('+folders.length+') · '+ids.length+(ids.length===1?' paper':' papers') : 'Papers on your computer'}</b>
        <p className="hint">{folders.length ? 'Rescan to find changes. Unlinking keeps Library copies.' :
          'Include subfolders and save a Library copy of each readable PDF. Both tools share these links.'}</p></div>
      <button className="link" disabled={blocked} onClick={()=>showInput(!input)}>{input?'Close':'Paste paths'}</button>
      <button className="btn sm" disabled={blocked} onClick={()=>void run()}><FolderPlus size={15}/>Link folders</button>
    </div>
    {input && <div className="ri-folder-row"><textarea className="input" aria-label="PDF folder paths" rows={2}
      placeholder="One full folder path per line" value={paths} disabled={blocked} onChange={e=>setPaths(e.target.value)}/>
      <button className="btn sm primary" disabled={blocked || !parsed.length} onClick={()=>void run(parsed)}>Link paths</button></div>}
    {scanning===project.id && <div className="ri-folder-row" role="status">Scanning folders and reading PDFs…
      <button className="btn sm" onClick={()=>void window.api.cancelRecovery().catch(e=>fail(errorMessage(e)))}>Stop</button></div>}
    {folders.length>0 && <details className="ri-folder-list" open={folders.length<=2 || folders.some(f=>!!f.skipped)}>
      <summary>Manage folders and select papers{ids.length>40?' · Up to 40 per analysis':''}</summary>
      {folders.length>1 && <div className="ri-folder-row"><div>All linked papers</div>{batches(ids)}
        <button className="btn sm" disabled={blocked} onClick={()=>void run(folders.map(f=>f.path))}>Rescan all</button></div>}
      {folders.map(folder=>{
        const list = folderSelection([folder], articles)
        const parts = folder.path.split(/[\\/]/).filter(Boolean)
        return <div key={folder.path} className="ri-folder-row">
          <div><span title={folder.path}><b>{parts.at(-1) || folder.path}</b>
            {parts.length>1 && <small> · {parts.slice(0,-1).join(' / ')}</small>}</span>
            {!list.length && <p className="hint">No readable PDFs found.</p>}
            {!!folder.skipped && <details><summary>{folder.skipped} skipped</summary>
              {folder.problems.map((msg,i)=><p key={i} className="hint">{msg}</p>)}
              {folder.skipped>folder.problems.length && <p className="hint">Showing the first {folder.problems.length} issues.</p>}</details>}</div>
          {batches(list)}
          <button className="btn sm" disabled={blocked} onClick={()=>void run([folder.path])}><RefreshCw size={13}/>Rescan</button>
          <button className="link" disabled={blocked} onClick={()=>{
            fail('')
            void update({type:'unlinkFolder',projectId:project.id,path:folder.path},next=>{
              const other = next.projects.find(p=>p.id===project.id)?.paperFolders ?? []
              onChoose(folderSelection(other,articles))
            }).catch(e=>fail(errorMessage(e)))
          }}><Unlink size={13}/> Unlink</button>
        </div>
      })}
    </details>}
    {error && <p className="alert" role="alert">{error}</p>}
  </section>
}
