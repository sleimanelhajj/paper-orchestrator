import { app, BrowserWindow, dialog, ipcMain, Notification } from 'electron'
import { join } from 'node:path'
import { promises as fs } from 'node:fs'
import type { MonitorAction, MonitorView } from '../shared/monitor'
import { DEFAULT_PROJECT, type Article } from '../shared/research'
import type { ProviderId } from '../shared/ipc'
import { MonitorStore, createAlert, due, receive, schedule, searchAlert, view } from '../engine/monitor'
import { baseline, additions, extendReview } from '../engine/monitor-review'
import { exportScreening, protocol, decide, screen } from '../engine/screening'
import { addRecords, getPaper, getWorkspace, readPages } from './research'
import { listRuns } from './runs'
import { withStudioAI } from './studio'
import { loadSettings } from './settings'

async function articles(projectId: string): Promise<Article[]> {
  const workspace = await getWorkspace()
  if (!workspace.projects.some(p => p.id === projectId)) throw new Error('Choose an existing project.')
  return workspace.articles.filter(a => a.projects.includes(projectId))
    .map(a => ({ ...a, runs: a.runs.filter(r => r.projectId === projectId) }))
}

export function registerMonitor(): void {
  const store = new MonitorStore(join(app.getPath('userData'), 'research', 'monitor.json'))
  const checks = new Set<string>()
  const lifetime = new AbortController()
  let active: AbortController | undefined
  async function snapshot(id: string): Promise<MonitorView> {
    return view(await store.get(id), await articles(id))
  }

  async function check(id: string, alertId: string, automatic: boolean): Promise<void> {
    if (checks.has(alertId)) {
      if (automatic) return
      throw new Error('This search is already running.')
    }
    checks.add(alertId)
    try {
      const alert = (await store.get(id)).alerts.find(a => a.id === alertId)
      const now = Date.now()
      if (!alert || (automatic && !due(alert, now))) return
      const library = await articles(id)
      const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(45000)])
      const hits = await searchAlert(alert, signal, now).catch(() => undefined)
      if (lifetime.signal.aborted) return
      let count = 0
      await store.edit(id, p => {
        const current = p.alerts.find(a => a.id === alertId)
        if (!current || (automatic && current.frequency === 'manual')) return
        count = receive(current, hits, library, now)
      })
      if (!automatic) return
      for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed()) win.webContents.send('monitor:changed', id)
      if (count && Notification.isSupported()) new Notification({ title: 'Research alerts',
        body: count + (count === 1 ? ' new publication' : ' new publications') + ' ready to review in your saved searches.' }).show()
    } finally { checks.delete(alertId) }
  }

  let polling = false
  async function poll(): Promise<void> {
    if (polling || lifetime.signal.aborted) return
    polling = true
    try {
      for (const p of await store.all()) for (const alert of p.alerts) {
        if (lifetime.signal.aborted) return
        if (due(alert, Date.now())) await check(p.projectId, alert.id, true).catch(() => {})
      }
    } catch { /* Manual access surfaces read errors without overwriting the data. */ }
    finally { polling = false }
  }
  const timer = setInterval(() => void poll(), 15 * 60000)
  timer.unref()
  void poll()
  app.once('before-quit', () => { clearInterval(timer); lifetime.abort(); active?.abort() })

  ipcMain.handle('monitor:get', (_event, id: string) => snapshot(id))
  ipcMain.handle('monitor:act', async (_event, id: string, action: MonitorAction) => {
    const library = await articles(id)
    if (action.type === 'check') await check(id, action.id, false)
    else if (action.type === 'save') {
      const record = (await store.get(id)).alerts.find(a => a.id === action.id)?.records.find(r => r.id === action.match && !r.hidden)
      if (!record) throw new Error('Select a current search result.')
      await addRecords(id, [record.paper])
    } else {
      await store.edit(id, project => {
        if (action.type === 'protocol') project.protocol = protocol(action)
        else if (action.type === 'decide') project.decisions.push(decide(project.protocol, screen(library, project.decisions), action))
        else if (action.type === 'alert') {
          const watch = createAlert(action.query, action.frequency)
          if (project.alerts.some(a => a.query.toLowerCase() === watch.query.toLowerCase())) throw new Error('This search is already saved.')
          project.alerts.unshift(watch)
        } else {
          const watch = project.alerts.find(a => a.id === action.id)
          if (!watch) throw new Error('Select a saved search.')
          if (action.type === 'frequency') watch.frequency = schedule(action.frequency)
          else if (action.type === 'remove') project.alerts = project.alerts.filter(a => a.id !== action.id)
          else if (action.type === 'dismiss') {
            const record = watch.records.find(r => r.id === action.match)
            if (record) record.hidden = true
          } else throw new Error('Unknown review action.')
        }
      })
    }
    return snapshot(id)
  })

  ipcMain.handle('monitor:export', async (_event, id: string) => {
    const library = await articles(id)
    const current = await store.get(id)
    const result = await dialog.showOpenDialog({ title: 'Save a new screening folder', properties: ['openDirectory', 'createDirectory'] })
    if (result.canceled || !result.filePaths[0]) return null
    const dir = await fs.mkdtemp(join(result.filePaths[0], 'Screening - '))
    await exportScreening(dir, library, current.protocol, current.decisions)
    return dir
  })
  async function inspect(id: string, runId: string, library: Article[]) {
    const run = (await listRuns()).find(r => r.runId === runId && (r.projectId ?? DEFAULT_PROJECT) === id)
    if (!run) throw new Error('Select a review in this project.')
    return baseline(run, (await store.get(id)).revisions, library)
  }
  ipcMain.handle('monitor:inspect', async (_event, id: string, runId: string) =>
    (await inspect(id, runId, await articles(id))).base)
  ipcMain.handle('monitor:cancel', () => active?.abort())
  ipcMain.handle('monitor:revise', async (_event, id: string, runId: string, ids: string[], provider: ProviderId) => {
    if (active) throw new Error('Another review update is running.')
    const ctl = new AbortController()
    active = ctl
    try {
      const library = await articles(id)
      const prior = await inspect(id, runId, library)
      const chosen = additions(ids, prior.base, library)
      const { outputDir } = await loadSettings()
      const revision = await withStudioAI(provider, ctl.signal, llm =>
        extendReview(prior, runId, chosen, llm, readPages, getPaper, outputDir, ctl.signal))
      await store.edit(id, p => p.revisions.push(revision))
      return snapshot(id)
    } catch (e) {
      if (ctl.signal.aborted) throw new Error('Review update stopped.')
      throw e
    } finally { active = undefined }
  })
}
