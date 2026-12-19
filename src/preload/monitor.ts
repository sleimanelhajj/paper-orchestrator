import { ipcRenderer } from 'electron'
import type { MonitorApi } from '../shared/monitor'

export const monitor: MonitorApi = {
  get: projectId => ipcRenderer.invoke('monitor:get', projectId),
  act: (projectId, action) => ipcRenderer.invoke('monitor:act', projectId, action),
  exportFlow: projectId => ipcRenderer.invoke('monitor:export', projectId),
  inspect: (projectId, runId) => ipcRenderer.invoke('monitor:inspect', projectId, runId),
  revise: (projectId, runId, ids, provider) => ipcRenderer.invoke('monitor:revise', projectId, runId, ids, provider),
  cancel: () => ipcRenderer.invoke('monitor:cancel'),
  onChange(listener) {
    const handler = (_event: Electron.IpcRendererEvent, id: string): void => listener(id)
    ipcRenderer.on('monitor:changed', handler)
    return () => { ipcRenderer.removeListener('monitor:changed', handler) }
  }
}
