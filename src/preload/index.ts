import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type PaperApi, type RunEvent } from '../shared/ipc'
import { studio, peer } from './studio'
import { references } from './references'

const api: PaperApi = {
  studio, peer, references,
  workspace: () => ipcRenderer.invoke(IPC.workspace),
  updateResearch: action => ipcRenderer.invoke(IPC.updateResearch, action),
  research: query => ipcRenderer.invoke(IPC.research, query),
  passages: (id, claim) => ipcRenderer.invoke(IPC.passages, id, claim),
  cancelRecovery: () => ipcRenderer.invoke(IPC.cancelRecovery),
  cancelResearch: () => ipcRenderer.invoke(IPC.cancelResearch),
  pauseRun: (id, paused) => ipcRenderer.invoke(IPC.pauseRun, id, paused),
  continueReview: id => ipcRenderer.invoke(IPC.continueReview, id),
  resumeReview: id => ipcRenderer.invoke(IPC.resumeReview, id),
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  saveSettings: (s) => ipcRenderer.invoke(IPC.saveSettings, s),
  checkTools: () => ipcRenderer.invoke(IPC.checkTools),
  installTool: (id) => ipcRenderer.invoke(IPC.installTool, id),
  signIn: (id) => ipcRenderer.invoke(IPC.signIn, id),
  listTemplates: () => ipcRenderer.invoke(IPC.listTemplates),
  pickFolder: (title) => ipcRenderer.invoke(IPC.pickFolder, title),
  pickPdfFolders: () => ipcRenderer.invoke(IPC.pickPdfFolders),
  pickPdfs: () => ipcRenderer.invoke(IPC.pickPdfs),
  listLibrary: () => ipcRenderer.invoke(IPC.listLibrary),
  lastReviewPrompt: projectId => ipcRenderer.invoke(IPC.lastReviewPrompt, projectId),
  listFiles: (dir) => ipcRenderer.invoke(IPC.listFiles, dir),
  startRun: (req) => ipcRenderer.invoke(IPC.startRun, req),
  cancelRun: (runId) => ipcRenderer.invoke(IPC.cancelRun, runId),
  listRuns: () => ipcRenderer.invoke(IPC.listRuns),
  renameRun: (id, title) => ipcRenderer.invoke(IPC.renameRun, id, title),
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
