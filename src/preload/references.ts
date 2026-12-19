import { ipcRenderer } from 'electron'
import type { ReferenceApi } from '../shared/references'

export const references: ReferenceApi = {
  list: id => ipcRenderer.invoke('references:list', id),
  label: change => ipcRenderer.invoke('references:label', change),
  importFile: id => ipcRenderer.invoke('references:import', id),
  exportFile: request => ipcRenderer.invoke('references:export', request)
}
