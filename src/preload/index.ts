import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type PaperApi, type RunEvent } from '../shared/ipc'

const api: PaperApi = {
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  saveSettings: (s) => ipcRenderer.invoke(IPC.saveSettings, s),
  checkTools: () => ipcRenderer.invoke(IPC.checkTools),
  installTool: (id) => ipcRenderer.invoke(IPC.installTool, id),
  signIn: (id) => ipcRenderer.invoke(IPC.signIn, id),
  listTemplates: () => ipcRenderer.invoke(IPC.listTemplates),
  pickFolder: (title) => ipcRenderer.invoke(IPC.pickFolder, title),
  pickPdfs: () => ipcRenderer.invoke(IPC.pickPdfs),
  listLibrary: () => ipcRenderer.invoke(IPC.listLibrary),
  lastReviewPrompt: () => ipcRenderer.invoke(IPC.lastReviewPrompt),
  listFiles: (dir) => ipcRenderer.invoke(IPC.listFiles, dir),
  startRun: (req) => ipcRenderer.invoke(IPC.startRun, req),
  cancelRun: (runId) => ipcRenderer.invoke(IPC.cancelRun, runId),
  listRuns: () => ipcRenderer.invoke(IPC.listRuns),
  openPath: (p) => ipcRenderer.invoke(IPC.openPath, p),
  onRunEvent: (cb) => {
    const h = (_e: Electron.IpcRendererEvent, ev: RunEvent): void => cb(ev)
    ipcRenderer.on(IPC.runEvent, h)
    return () => ipcRenderer.removeListener(IPC.runEvent, h)
  },
  askHelp: (question, provider, screen, history) => ipcRenderer.invoke(IPC.askHelp, question, provider, screen, history),
  cancelHelp: () => ipcRenderer.invoke(IPC.cancelHelp),
  appVersion: () => ipcRenderer.invoke(IPC.appVersion),
  listSkills: () => ipcRenderer.invoke(IPC.listSkills),
  importSkill: (kind) => ipcRenderer.invoke(IPC.importSkill, kind),
  setSkillEnabled: (id, enabled) => ipcRenderer.invoke(IPC.setSkillEnabled, id, enabled),
  removeSkill: (id) => ipcRenderer.invoke(IPC.removeSkill, id),
  readSkill: (id) => ipcRenderer.invoke(IPC.readSkill, id)
}

contextBridge.exposeInMainWorld('api', api)
