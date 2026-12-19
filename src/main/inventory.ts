import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { join } from 'node:path'
import { promises as fs } from 'node:fs'
import { InventoryDatabase } from '../engine/inventory-db'
import { extractInventory } from '../engine/inventory'
import { mapLimit } from '../engine/util'
import { providerSession } from './studio'
import { getWorkspace, onLibraryUpdate, readPages } from './research'
import { loadSettings } from './settings'
import type { Article } from '../shared/research'
import type { ProviderId } from '../shared/ipc'
import type { AutomaticStatus, PaperInventory, InventoryStatus } from '../shared/inventory'

let db: InventoryDatabase
let active: { ctl: AbortController; automatic: boolean; state: InventoryStatus } | undefined
let last: InventoryStatus | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let quitting = false
let storageError = ''
let ready: Promise<void>

async function scope(projectId: string) {
  const view = await getWorkspace()
  if (projectId !== '*' && !view.projects.some(p => p.id === projectId)) throw new Error('Choose a project.')
  const articles = view.articles.filter(a => projectId === '*' || a.projects.includes(projectId))
  const ids = new Set(articles.map(a => a.id))
  const verify = (id:string) => { if (!ids.has(id)) throw new Error('Paper no longer available in this project.') }
  return { articles,verify }
}

async function list(articles: Article[]): Promise<PaperInventory[]> {
  const entries = await mapLimit(articles,12,a => db.read(a))
  return entries.flatMap(e => e ? [e] : [])
}

function notify(state: InventoryStatus): void {
  last = { ...state,errors:state.errors.slice() }
  for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed()) win.webContents.send('inventory:change',last)
}

async function automatic(): Promise<AutomaticStatus> {
  await ready
  const state = await db.state()
  return { enabled:state.enabled,pending:state.pending.length,failed:state.failed.length,failedIds:state.failed.map(e => e.articleId),
    running:!!active?.automatic,message:storageError || state.failed[0]?.message }
}

async function index(projectId: string, ids: string[], provider: ProviderId, force: boolean, background: boolean): Promise<InventoryStatus> {
  if (!Array.isArray(ids) || !ids.length || !['chatgpt','claude'].includes(provider)) throw new Error('Select papers and an AI provider.')
  if (active) throw new Error('The library is already being indexed.')
  const ctl = new AbortController()
  const state: InventoryStatus = { projectId:'*',running:true,total:new Set(ids).size,completed:0,reused:0,errors:[] }
  active = { ctl,state,automatic:background }
  try {
    const { articles,verify } = await scope(projectId)
    const wanted = new Set(ids)
    wanted.forEach(verify)
    const selected = articles.filter(a => wanted.has(a.id))
    const settings = await loadSettings()
    notify(state)
    const finished = new Set<string>()
    const fail = async (a: Article, err: unknown) => {
      const message = (err instanceof Error ? err.message : 'Extraction failed').slice(0,280)
      if (!ctl.signal.aborted && await db.finish(a,undefined,message)) state.errors.push({articleId:a.id,message})
    }
    try {
      await providerSession(provider,ctl.signal, async llm => {
        await mapLimit(selected,background ? 2 : Math.min(3,settings.concurrency),async a => {
          if (ctl.signal.aborted) return
          try {
            const previous = force ? undefined : await db.read(a)
            if (previous && previous.status !== 'unavailable') {
              state.reused++
              await db.finish(a,previous)
            } else {
              const pages = await readPages(a.id)
              ctl.signal.throwIfAborted()
              const result = await extractInventory(a,pages,llm,ctl.signal)
              ctl.signal.throwIfAborted()
              result.updatedAt = Date.now()
              await db.finish(a,result)
            }
          } catch (err) {
            if (ctl.signal.aborted) return
            await fail(a,err)
          }
          finished.add(a.id)
          state.completed++
          notify(state)
        })
      })
    } catch (err) {
      if (!ctl.signal.aborted) {
        for (const a of selected) if (!finished.has(a.id)) await fail(a,err)
        if (!background) throw err
      }
    }
  } finally {
    active = undefined
    state.running = false
    state.cancelled = ctl.signal.aborted
    notify(state)
    schedule()
  }
  return state
}

function schedule(): void {
  if (timer || quitting || active) return
  timer = setTimeout(() => {
    timer = undefined
    void drain().catch(e => { storageError = e instanceof Error ? e.message : 'Could not update the library inventory.' })
  },800)
}

async function drain(): Promise<void> {
  await ready
  const state = await db.state()
  if (!state.enabled || !state.pending.length || quitting || active) return
  const { provider } = await loadSettings()
  if (active || quitting || !(await db.state()).enabled) return
  await index('*', state.pending.slice(0,40),provider,false,true)
}

function csvEntry(value: unknown): string {
  const s = String(value ?? '')
  return '"' + (/^[\s\u0000-\u001f]*[=+@-]/.test(s) ? "'" : '') + s.replace(/"/g,'""') + '"'
}

async function exportCsv(projectId: string,ids?: string[]): Promise<string | null> {
  const { articles,verify } = await scope(projectId)
  ids?.forEach(verify)
  const selected = ids ? articles.filter(a => ids.includes(a.id)) : articles
  const entries = await list(selected)
  const rows: unknown[][] = [['Resource type','Resource','Group','Usage','Paper','Year','DOI','Evidence scope','Location','Source passage','Confidence']]
  for (const entry of entries) {
    const a = selected.find(v => v.id === entry.articleId)!
    for (const item of entry.items) for (const passage of item.evidence)
      rows.push([item.kind,item.name,item.canonical,item.role,a.title,a.year,a.doi,entry.status,passage.location,passage.text,item.confidence])
  }
  if (rows.length < 2) throw new Error('No extracted resources are available to export.')
  const choice = await dialog.showSaveDialog({ defaultPath:'Research inventory.csv',filters:[{name:'CSV',extensions:['csv']}] })
  if (!choice.filePath || choice.canceled) return null
  if (!/\.csv$/i.test(choice.filePath)) throw new Error('Choose a file ending in .csv.')
  await fs.writeFile(choice.filePath,'\ufeff'+rows.map(row => row.map(csvEntry).join(',')).join('\r\n'),'utf8')
  return choice.filePath
}


export function registerInventory(): void {
  db = new InventoryDatabase(join(app.getPath('userData'),'inventory'))
  // Snapshot once on upgrade. Only subsequently added or recovered sources run automatically.
  ready = getWorkspace().then(async view => {
    await db.observe(view.articles)
    onLibraryUpdate(async articles => {
      try {
        if (await db.observe(articles)) schedule()
      } catch { storageError = 'Could not update the inventory index. Check storage permissions.' }
    })
    schedule()
  }).catch(() => { storageError = 'Could not initialize the research inventory. Check local storage and restart.' })
  app.on('before-quit',() => {
    quitting = true
    if (timer) clearTimeout(timer)
    active?.ctl.abort()
  })
  ipcMain.handle('inventory:list',async (_,pid) => { await ready; return list((await scope(pid)).articles) })
  ipcMain.handle('inventory:automatic',() => automatic())
  ipcMain.handle('inventory:set-automatic',async (_,enabled) => {
    await ready
    if (typeof enabled !== 'boolean') throw new Error('Choose whether to index new papers automatically.')
    await db.configure(enabled)
    if (!enabled && active?.automatic) active.ctl.abort()
    if (enabled) schedule()
    if (!active) notify(last ?? {projectId:'*',running:false,total:0,completed:0,reused:0,errors:[]})
  })
  ipcMain.handle('inventory:status',() => last)
  ipcMain.handle('inventory:start',async (_,pid,ids,provider,force) => { await ready; return index(pid,ids,provider,!!force,false) })
  ipcMain.handle('inventory:cancel',async () => {
    if (active?.automatic) await db.configure(false)
    active?.ctl.abort()
  })
  ipcMain.handle('inventory:export',(_,pid,ids) => exportCsv(pid,ids))
}
