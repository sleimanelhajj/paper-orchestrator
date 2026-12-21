import { ipcRenderer } from 'electron'
import type { StudioApi } from '../shared/studio'
import type { PeerApi, PeerStatus } from '../shared/peer'

export const studio: StudioApi = {
  plan: (...args) => ipcRenderer.invoke('studio:plan',...args),
  polish: (...args) => ipcRenderer.invoke('studio:polish',...args),
  checkWriting: (...args) => ipcRenderer.invoke('studio:check-writing',...args),
  lastThesisCheck: id => ipcRenderer.invoke('studio:last-thesis-check',id),
  reviewChapter: id => ipcRenderer.invoke('studio:review-chapter', id),
  exportThesis: id => ipcRenderer.invoke('studio:export-thesis', id),
  thesis: (project,action) => ipcRenderer.invoke('studio:thesis',project,action),
  pages: (project,id) => ipcRenderer.invoke('studio:pages',project,id),
  pdf: (project,id) => ipcRenderer.invoke('studio:pdf',project,id),
  notes: id => ipcRenderer.invoke('studio:notes',id),
  saveNote: note => ipcRenderer.invoke('studio:save-note',note),
  deleteNote: (project,id) => ipcRenderer.invoke('studio:delete-note',project,id),
  ask: query => ipcRenderer.invoke('studio:ask',query),
  turns: id => ipcRenderer.invoke('studio:turns',id),
  cancel: id => ipcRenderer.invoke('studio:cancel',id),
  chapters: id => ipcRenderer.invoke('studio:chapters',id),
  saveChapter: (chapter,version) => ipcRenderer.invoke('studio:save-chapter',chapter,version),
  exportChapters: id => ipcRenderer.invoke('studio:export-chapters',id)
}

export const peer: PeerApi = {
  rename: (project,id,value) => ipcRenderer.invoke('peer:rename',project,id,value),
  pick: () => ipcRenderer.invoke('peer:pick'),
  start: q => ipcRenderer.invoke('peer:start',q),
  status: id => ipcRenderer.invoke('peer:get-status',id),
  cancel: id => ipcRenderer.invoke('peer:cancel',id),
  list: id => ipcRenderer.invoke('peer:list',id),
  open: (project,id) => ipcRenderer.invoke('peer:open',project,id),
  remove: (project,id) => ipcRenderer.invoke('peer:remove',project,id),
  exportReport: (project,id) => ipcRenderer.invoke('peer:export',project,id),
  onStatus(listener) {
    const handler = (_: Electron.IpcRendererEvent,status: PeerStatus) => listener(status)
    ipcRenderer.on('peer:status',handler)
    return () => { ipcRenderer.removeListener('peer:status',handler) }
  }
}
