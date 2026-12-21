import { app, dialog, ipcMain, shell, BrowserWindow } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'node:path'
import { IPC, type AppSettings, type SkillImportKind, type ToolCheck } from '../shared/ipc'
import { checkTools, installTool, signIn, type ToolOverrides } from '../engine/setup'
import { loadSettings, saveSettings } from './settings'
import { listLibrary } from '../engine/evidence'
import { askHelp, cancelHelp } from './help'
import { listTemplates } from './templates'
import { importSkillMain, listSkillsMain, readSkillMain, removeSkillMain, setSkillEnabledMain } from './skills'
import { getWorkspace, updateResearch, cancelRecovery } from './research'
import { cancelResearch, research, passages } from './insights'
import { DEFAULT_PROJECT } from '../shared/research'
import { registerStudio } from './studio'
import { registerReferences } from './references'
import { registerPeer } from './peer'
import { pauseRun, continueReview, resumeReview, cancelRun, listRuns, renameRun, startRun, toolsDir } from './runs'

async function overrides(): Promise<ToolOverrides> {
  const s = await loadSettings()
  return { latexPath: s.latexPath || undefined, pythonPath: s.pythonPath || undefined, toolsDir: toolsDir() }
}

export function registerIpc(getWindow: () => BrowserWindow | null): void {
  registerStudio()
  registerReferences()
  registerPeer()
  ipcMain.handle(IPC.getSettings, () => loadSettings())
  ipcMain.handle(IPC.saveSettings, (_e, s: AppSettings) => saveSettings(s))
  ipcMain.handle(IPC.checkTools, async () => checkTools(await overrides()))
  ipcMain.handle(IPC.installTool, async (e, id: ToolCheck['id']) =>
    installTool(id, await overrides(), (message) => {
      if (!e.sender.isDestroyed())
        e.sender.send(IPC.runEvent, { type: 'log', runId: 'setup', level: 'info', message, time: Date.now() })
    })
  )
  ipcMain.handle(IPC.signIn, (_e, id: 'claude' | 'codex') => signIn(id))
  ipcMain.handle(IPC.listTemplates, () => listTemplates())
  ipcMain.handle(IPC.pickFolder, async (_e, title: string) => {
    const win = getWindow()
    const opts = { title, properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[] }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0]
  })
  ipcMain.handle(IPC.listLibrary, async () => listLibrary(await listRuns()))
  ipcMain.handle(IPC.workspace, () => getWorkspace())
  ipcMain.handle(IPC.updateResearch, (_e, action) => updateResearch(action))
  ipcMain.handle(IPC.research, (_e, query) => research(query))
  ipcMain.handle(IPC.passages, (_e, id, claim) => passages(id, claim))
  ipcMain.handle(IPC.cancelResearch, () => cancelResearch())
  ipcMain.handle(IPC.cancelRecovery, () => cancelRecovery())
  ipcMain.handle(IPC.pauseRun, (_e, id, paused) => pauseRun(id, paused))
  ipcMain.handle(IPC.continueReview, (_e, id) => continueReview(id))
  ipcMain.handle(IPC.resumeReview, (e, id) => resumeReview(id, e.sender))
  ipcMain.handle(IPC.lastReviewPrompt, async (_e, projectId = DEFAULT_PROJECT) => {
    const latest = (await listRuns()).find(run => run.kind === 'review' && run.status === 'done' && (run.projectId ?? DEFAULT_PROJECT) === projectId)
    if (!latest) return ''
    try {
      const saved = JSON.parse(await fs.readFile(join(latest.runDir, 'search.json'), 'utf8'))
      return [saved.topic, saved.focus].filter(value => typeof value === 'string' && value.trim()).join('\n\n')
    } catch { return '' }
  })
  ipcMain.handle(IPC.pickPdfFolders, async () => {
    const win = getWindow()
    const opts: Electron.OpenDialogOptions = { title: 'Add PDF folders', properties: ['openDirectory', 'multiSelections'] }
    const result = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return result.canceled ? [] : result.filePaths
  })
  ipcMain.handle(IPC.pickPdfs, async () => {
    const win = getWindow()
    const opts: Electron.OpenDialogOptions = { title: 'Add papers to analyze', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF papers', extensions: ['pdf'] }] }
    const result = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return result.canceled ? [] : result.filePaths
  })
  ipcMain.handle(IPC.listFiles, async (_e, dir: string) => {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true })
      return entries.filter((d) => d.isFile()).map((d) => d.name).sort((a, b) => a.localeCompare(b))
    } catch {
      return []
    }
  })
  ipcMain.handle(IPC.startRun, (e, req) => startRun(req, e.sender))
  ipcMain.handle(IPC.cancelRun, (_e, runId: string) => cancelRun(runId))
  ipcMain.handle(IPC.listRuns, () => listRuns())
  ipcMain.handle(IPC.renameRun, (_, id, value) => renameRun(id, value))
  ipcMain.handle(IPC.openPath, async (_e, p: string) => {
    const err = await shell.openPath(p)
    if (err) throw new Error(err)
  })
  ipcMain.handle(IPC.listSkills, () => listSkillsMain())
  ipcMain.handle(IPC.importSkill, (_e, kind: SkillImportKind) => importSkillMain(kind === 'folder' ? 'folder' : 'file', getWindow()))
  ipcMain.handle(IPC.setSkillEnabled, (_e, id: string, enabled: boolean) => setSkillEnabledMain(id, !!enabled))
  ipcMain.handle(IPC.removeSkill, (_e, id: string) => removeSkillMain(id))
  ipcMain.handle(IPC.readSkill, (_e, id: string) => readSkillMain(id))
  ipcMain.handle(IPC.askHelp, (_e, question, provider, screen, history) => askHelp(question, provider, screen, history))
  ipcMain.handle(IPC.cancelHelp, () => cancelHelp())
  ipcMain.handle(IPC.appVersion, () => app.getVersion())
}
