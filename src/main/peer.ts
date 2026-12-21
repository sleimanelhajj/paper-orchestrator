import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { promises as fs } from 'node:fs'
import { panel, type PeerRequest, type PeerStatus, type PeerReport } from '../shared/peer'
import { reviewManuscript, validatePeer } from '../engine/peer-review'
import { readDraft } from '../engine/manuscript'
import { saveAtomic } from '../engine/research-cache'
import { DownloadHosts, Slots } from '../engine/download-control'
import { retrieve } from '../engine/evidence'
import { projectContext, providerSession } from './studio'
import { loadSettings } from './settings'
import { readPages } from './research'
import { runTitle } from './runs-core'

const controllers = new Map<string,AbortController>()
const status = new Map<string,PeerStatus>()
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
function folder(projectId: string): string {
  if (projectId !== 'general' && !uuid.test(projectId)) throw new Error('Choose a project.')
  return join(app.getPath('userData'),'studio',projectId,'peer-reports')
}
function file(projectId: string,id: string): string {
  if (!uuid.test(id)) throw new Error('Choose a saved report.')
  return join(folder(projectId),id+'.json')
}
async function open(projectId: string,id: string): Promise<PeerReport> {
  const path = file(projectId,id)
  const stat = await fs.lstat(path)
  if (!stat.isFile() || stat.size > 16*1024*1024) throw new Error('Invalid report.')
  const report = JSON.parse(await fs.readFile(path,'utf8'))
  if (report.projectId !== projectId || report.id !== id) throw new Error('Report no longer available.')
  return report
}
function update(next: PeerStatus): void {
  status.set(next.projectId,next)
  for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed()) win.webContents.send('peer:status',next)
}

async function start(q: PeerRequest): Promise<PeerReport> {
  validatePeer(q)
  const projectId = q.projectId
  if (controllers.has(projectId)) throw new Error('A review is already running in this project.')
  const ctl = new AbortController()
  controllers.set(projectId,ctl)
  const hosts = new DownloadHosts(), workers = new Slots(2)
  let temp: string | undefined
  try {
    update({ projectId,phase:'search',message:'Preparing project evidence',completed:[] })
    const { articles } = await projectContext(projectId)
    const settings = await loadSettings()
    temp = await fs.mkdtemp(join(tmpdir(),'po-compare-'))
    const runDir = temp
    const report = await reviewManuscript(q,{
      articles, pages:readPages, key:settings.semanticScholarApiKey || undefined, progress:update,signal:ctl.signal,
      online:async (paper,signal) => {
        const { document } = await retrieve(paper,{ signal, runDir },hosts,workers)
        if (!document) return []
        return document.text.pages.map((text,i) => ({ text, articleId:'',location:document.file.endsWith('.txt') ? 'Article text' : 'Page ' + (i+1) }))
      },
      client:async (provider,_reviewer,work) => {
        let model = 'default'
        const raw = await providerSession(provider,ctl.signal,work,name => { model = name })
        return { raw,model }
      }
    })
    ctl.signal.throwIfAborted()
    await saveAtomic(file(projectId,report.id),report)
    update({ projectId,phase:'done',message:'Review saved',completed:panel.map(r => r.id),reportId:report.id })
    return report
  } catch (e) {
    const message = ctl.signal.aborted ? 'Draft review stopped.' : (e instanceof Error ? e.message : 'Review failed.')
    update({projectId,phase:'failed',message,completed:status.get(projectId)?.completed ?? []})
    throw new Error(message)
  } finally {
    controllers.delete(projectId)
    if (temp) await fs.rm(temp,{recursive:true,force:true}).catch(() => {})
  }
}

function markdown(report: PeerReport): string {
  const escape = (text: string) => text.replace(/\s+/g,' ').replace(/([\\*_~#\[\]<>|])/g,'\\$1')
  const body = ['# Review of ' + escape(report.draft.name), new Date(report.createdAt).toISOString().slice(0,10),
    report.screened + ' candidate records, ' + report.prior.length + ' readable comparisons. ' +
    (report.draft.truncated ? 'Some draft text was unavailable. ' : '') + 'Reviewers worked independently and may share a model. Check priority, interpretation and evidence yourself. A missing match cannot establish novelty.']
  for (const o of report.opinions) {
    body.push('## ' + panel.find(r => r.id === o.reviewer)?.name + ' · ' + o.provider + ' · ' + escape(o.model))
    if (o.error) body.push(escape(o.error))
    for (const f of o.findings) {
      body.push('### ' + escape(report.draft.pages.find(p => p.number === f.page)?.label ?? '') + ' · ' + f.severity,
        '> ' + escape(f.quote),escape(f.issue),'**Suggested revision**  \n'+escape(f.action))
      const c = f.comparison
      if (c) {
        const p = report.prior[c.paper-1]
        body.push('**Comparison · '+c.verdict+'**  \n'+escape([p.title,p.year,p.doi ?? p.url,c.location].filter(Boolean).join(' · ')),
          '> '+escape(c.quote),'**Overlap**  \n'+escape(c.overlap),'**Distinction or uncertainty**  \n'+escape(c.difference))
      }
    }
  }
  body.push('## Search record', report.search.length ? report.search.map(s => '- '+escape([s.index,s.term,s.error || s.found+' retrieved'].join(' · '))).join('\n') : 'Project library only.')
  body.push('## Comparison papers',report.prior.map((p,i) => (i+1)+'. '+escape([p.title,p.year,p.doi ?? p.url,p.origin].filter(Boolean).join(' · '))).join('\n'))
  return body.join('\n\n')+'\n'
}

export function registerPeer(): void {
  app.on('before-quit',() => controllers.forEach(c => c.abort()))
  ipcMain.handle('peer:pick', async () => {
    const selection = await dialog.showOpenDialog({ title:'Choose your draft', properties:['openFile'],
      filters:[{ name:'Manuscript',extensions:['pdf','docx','tex','md','markdown','txt'] }] })
    if (selection.canceled || !selection.filePaths.length) return null
    return readDraft(selection.filePaths[0],new AbortController().signal)
  })
  ipcMain.handle('peer:start',(_,q) => start(q))
  ipcMain.handle('peer:get-status',(_,id) => status.get(id) ?? null)
  ipcMain.handle('peer:cancel',(_,id) => controllers.get(id)?.abort())
  ipcMain.handle('peer:list',async (_,projectId) => {
    const names = await fs.readdir(folder(projectId)).catch((e:NodeJS.ErrnoException) => {
      if (e.code !== 'ENOENT') throw e
      return [] as string[]
    })
    const out = []
    for (const name of names) {
      if (!name.endsWith('.json') || !uuid.test(name.slice(0,-5))) continue
      const r = await open(projectId,name.slice(0,-5)).catch(() => null)
      if (r) out.push({id:r.id,name:r.displayTitle ?? r.draft.name,createdAt:r.createdAt})
    }
    return out.sort((a,b) => b.createdAt-a.createdAt)
  })
  ipcMain.handle('peer:open',(_,pid,id) => open(pid,id))
  ipcMain.handle('peer:rename',async (_,pid,id,value) => {
    const report = await open(pid,id)
    const displayTitle = runTitle(value)
    await saveAtomic(file(pid,id),{...report,displayTitle})
    return displayTitle
  })
  ipcMain.handle('peer:remove',async (_,pid,id) => {
    await fs.unlink(file(pid,id))
    if (status.get(pid)?.reportId === id) status.delete(pid)
  })
  ipcMain.handle('peer:export',async (_,pid,id) => {
    const report = await open(pid,id)
    const result = await dialog.showSaveDialog({ defaultPath:'Manuscript review.md',filters:[{name:'Markdown',extensions:['md']}] })
    if (result.canceled || !result.filePath) return null
    if (!/\.md$/i.test(result.filePath)) throw new Error('Choose a Markdown file ending in .md.')
    await fs.writeFile(result.filePath,markdown(report),'utf8')
    return result.filePath
  })
}
