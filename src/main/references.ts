import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { extname, join } from 'node:path'
import { bibliography, parseReferences } from '../engine/references'
import { labelReferences, mergeReferences, ReferenceStore } from '../engine/references-store'
import { renderDocument, type DocumentFormat, type ExportTable } from '../engine/export-documents'
import { matrixTable, noteTable, referenceTable, reviewTable } from '../engine/export-content'
import { exportFormats, type ExportFormat, type ExportRequest, type LabelChange } from '../shared/references'
import { DEFAULT_PROJECT, type Article } from '../shared/research'
import { addRecords, getWorkspace } from './research'
import { listRuns } from './runs'
import { studioNotes } from './studio'

async function projectData(projectId: string) {
  const workspace = await getWorkspace()
  const project = workspace.projects.find(p => p.id === projectId)
  if (!project) throw new Error('Select an existing project.')
  const articles = workspace.articles.filter(a => a.projects.includes(projectId))
  const matrices = workspace.results.filter(m => m.projectId === projectId && m.mode === 'matrix')
  return { project, articles, matrices }
}

function selected(articles: Article[], ids?: string[]): Article[] {
  if (!Array.isArray(ids) || !ids.length) throw new Error('Select one or more references.')
  const index = new Map(articles.map(a => [a.id, a]))
  return [...new Set(ids)].map(id => {
    const a = index.get(id)
    if (!a) throw new Error('Some references no longer belong to this project. Refresh the list.')
    return a
  })
}

async function readFile(file: string): Promise<string> {
  const stat = await fs.lstat(file)
  if (!stat.isFile() || stat.size > 12 * 1024 * 1024) throw new Error('Choose a regular file up to 12 MB.')
  return fs.readFile(file, 'utf8')
}

async function printPdf(html: Buffer): Promise<Buffer> {
  const dir = await fs.mkdtemp(join(app.getPath('temp'), 'po-print-'))
  let win: BrowserWindow | undefined
  try {
    const file = join(dir, 'report.html')
    await fs.writeFile(file, html, { flag: 'wx' })
    win = new BrowserWindow({ show: false, webPreferences: {
      sandbox: true, nodeIntegration: false, contextIsolation: true, javascript: false, webSecurity: true
    } })
    await win.loadFile(file)
    return await win.webContents.printToPDF({ pageSize: 'A4', preferCSSPageSize: true, printBackground: true })
  } finally {
    win?.destroy()
    await fs.rm(dir, { recursive: true, force: true })
  }
}

async function saveAs(title: string, format: ExportFormat, encode: () => Promise<Buffer>): Promise<string | null> {
  if (!exportFormats.includes(format)) throw new Error('Choose a supported file format.')
  const stem = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 75)
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Export ' + format.toUpperCase(),
    defaultPath: 'Research - ' + stem + '.' + format,
    filters: [{ name: format.toUpperCase(), extensions: [format] }]
  })
  if (canceled || !filePath) return null
  if (extname(filePath).toLowerCase() !== '.' + format) throw new Error('Save using the .' + format + ' extension.')
  const bytes = await encode()
  const tmp = filePath + '.' + randomUUID() + '.tmp'
  try {
    await fs.writeFile(tmp, bytes, { flag: 'wx' })
    await fs.rename(tmp, filePath)
  } finally {
    await fs.unlink(tmp).catch(() => {})
  }
  return filePath
}

export function saveDocument(data: ExportTable, format: DocumentFormat): Promise<string | null> {
  if (!data.rows.length) throw new Error('There is nothing to export yet.')
  return saveAs(data.title, format, async () => {
    const output = renderDocument(data, format)
    return format === 'pdf' ? printPdf(output) : output
  })
}

export function registerReferences(): void {
  const store = new ReferenceStore(join(app.getPath('userData'), 'research', 'references.json'))
  ipcMain.handle('references:list', async (_event, id: string) => {
    await projectData(id)
    return store.edit(id)
  })
  ipcMain.handle('references:label', async (_event, change: LabelChange) => {
    const { articles } = await projectData(change.projectId)
    selected(articles, change.ids)
    return store.edit(change.projectId, details => labelReferences(details, change))
  })
  ipcMain.handle('references:import', async (_event, id: string) => {
    await projectData(id)
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Import Zotero or reference manager records', properties: ['openFile'],
      filters: [{ name: 'RIS or BibTeX', extensions: ['ris', 'bib', 'bibtex'] }]
    })
    if (canceled || !filePaths[0]) return null
    const suffix = extname(filePaths[0]).toLowerCase()
    if (!['.bib', '.bibtex', '.ris'].includes(suffix)) throw new Error('Select an RIS or BibTeX file.')
    const { records, skipped } = parseReferences(await readFile(filePaths[0]), suffix === '.ris')
    const articles = await addRecords(id, records.map(r => r.paper))
    const incoming = articles.map((a, i) => ({ ...records[i].details, id: a.id }))
    const details = await store.edit(id, list => mergeReferences(list, incoming))
    return { details, count: new Set(articles.map(a => a.id)).size, skipped }
  })
  ipcMain.handle('references:export', async (_event, request: ExportRequest) => {
    const { content, projectId, sourceId, format, ids } = request
    const { project, articles, matrices } = await projectData(projectId)
    if (content === 'references') {
      const chosen = selected(articles, ids)
      const details = await store.edit(projectId)
      if (format === 'bib' || format === 'ris') {
        return saveAs(project.name + ' references', format, async () => Buffer.from(bibliography(chosen, details, format === 'ris')))
      }
      return saveDocument(referenceTable(project.name, chosen, details), format)
    }
    if (format === 'bib' || format === 'ris') throw new Error('Only references can be exported to RIS or BibTeX.')
    if (content === 'notes') return saveDocument(noteTable(projectId, project.name, articles, await studioNotes(projectId)), format)
    if (content === 'matrix') {
      const matrix = matrices.find(m => m.id === sourceId)
      if (!matrix) throw new Error('Select a saved evidence matrix.')
      return saveDocument(matrixTable(articles, matrix), format)
    }
    if (content === 'review') {
      const run = (await listRuns()).find(r => r.runId === sourceId && r.kind === 'review' && r.status === 'done' &&
        (r.projectId ?? DEFAULT_PROJECT) === projectId)
      if (!run) throw new Error('Select a completed review.')
      const text = await readFile(join(run.runDir, 'review.md'))
      return saveDocument(reviewTable(run.title, text), format)
    }
    throw new Error('Choose what to export.')
  })
}
