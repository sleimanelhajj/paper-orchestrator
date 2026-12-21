import { app, dialog, ipcMain } from 'electron'
import type { ThesisAction } from '../shared/thesis'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { LLMClient, ProviderId } from '../engine/types'
import { createLLMClient } from '../engine/llm'
import { findCli } from '../engine/setup'
import type { Chapter, StudioNote, StudioQuery } from '../shared/studio'
import { StudioStore } from '../engine/studio-store'
import { studioAnswer } from '../engine/studio-ai'
import { getWorkspace, readPages, readProjectPdf } from './research'
import { loadSettings } from './settings'
import { friendlyError } from './runs-core'
import { saveDocument } from './references'

let instance: StudioStore | undefined
const store = () => instance ??= new StudioStore(join(app.getPath('userData'),'studio'))
export const studioNotes = (projectId: string) => store().notes(projectId)

export async function projectContext(id: string) {
  const workspace = await getWorkspace()
  const project = workspace.projects.find(p => p.id === id)
  if (!project) throw new Error('Select an existing project.')
  const articles = workspace.articles.filter(a => a.projects.includes(id))
  const ids = new Set(articles.map(a => a.id))
  function verify(articleId: string): void {
    if (!ids.has(articleId)) throw new Error('This paper does not belong to the selected project.')
  }
  return { project, articles, verify }
}

/** A separate CLI working directory per call keeps independent reviewers isolated. */
export async function providerSession<T>(requested: ProviderId | undefined, signal: AbortSignal,
  task: (llm: LLMClient) => Promise<T>, reportModel?: (model: string) => void): Promise<T> {
  signal.throwIfAborted()
  const { provider: preferred, models } = await loadSettings()
  const provider = requested ?? preferred
  if (provider !== 'chatgpt' && provider !== 'claude') throw new Error('Select a connected AI provider.')
  const cli = provider === 'claude' ? 'claude' : 'codex'
  const path = await findCli(cli)
  if (!path) throw new Error('Connect the selected provider in Setup.')
  const dir = await fs.mkdtemp(join(tmpdir(),'po-studio-'))
  try {
    signal.throwIfAborted()
    const llm = createLLMClient({ provider, models: models[provider], workDir: dir, signal, cliPaths: { [cli]:path },
      onCall: event => reportModel?.(event.model) })
    return await task(llm)
  } catch (e) {
    if (signal.aborted) throw new Error('Analysis stopped.')
    throw new Error(friendlyError(e).slice(0,420))
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

let occupied = false
export async function withStudioAI<T>(provider: ProviderId | undefined, signal: AbortSignal, task: (llm: LLMClient) => Promise<T>): Promise<T> {
  if (occupied) throw new Error('A workspace question, chapter or review update is in progress. Wait for it to finish or stop it first.')
  occupied = true
  try { return await providerSession(provider, signal, task) }
  finally { occupied = false }
}

const active = new Map<string, AbortController>()
async function ask(q: StudioQuery) {
  if (!q || !['chat','contradictions','selection','draft'].includes(q.mode) || typeof q.prompt !== 'string' ||
      !q.prompt.trim() || q.prompt.length > 12000 || (q.chapter != null && (typeof q.chapter !== 'string' || q.chapter.length > 160000)) ||
      (q.ids != null && (!Array.isArray(q.ids) || q.ids.length > 40))) throw new Error('Check the question and selected papers.')
  if (active.has(q.projectId)) throw new Error('Another workspace response is in progress for this project.')
  const ctl = new AbortController()
  active.set(q.projectId,ctl)
  try {
    const { project, articles, verify } = await projectContext(q.projectId)
    q.ids?.forEach(verify)
    if (q.selection) verify(q.selection.articleId)
    const [notes,turns] = await Promise.all([store().notes(project.id),store().turns(project.id)])
    const turn = await withStudioAI(q.provider,ctl.signal,llm =>
      studioAnswer(q,project,articles,notes,turns,readPages,llm,ctl.signal))
    ctl.signal.throwIfAborted()
    await store().saveTurn(turn)
    return turn
  } finally { active.delete(q.projectId) }
}

async function exportChapters(id: string): Promise<string | null> {
  const { project,articles } = await projectContext(id)
  const chapters = await store().chapters(id)
  const choice = await dialog.showMessageBox({type:'question',message:'Choose a manuscript format',
    buttons:['Word','PDF','Markdown','LaTeX','Cancel'],cancelId:4,defaultId:0})
  const format = (['docx','pdf','md','tex'] as const)[choice.response]
  if (!format) return null
  const rows = chapters.flatMap(c => [
    [c.title,c.body],
    ...c.sources.map((s,i) => {
      const a = articles.find(b => b.id === s.articleId)
      return ['[' + (i+1) + '] ' + (a?.title ?? 'Source'),[s.location,a?.doi,s.text].filter(Boolean).join(' · ')]
    })
  ])
  return saveDocument({ title:project.name, columns:['Chapter','Text'], rows, prose:true },format)
}

export function registerStudio(): void {
  ipcMain.handle('studio:thesis', async (_, id: string, action?: ThesisAction) => {
    await projectContext(id)
    if (action?.type !== 'link') return store().thesis(id, action)
    const choice = await dialog.showOpenDialog({
      title: 'Link the LAU template or your working thesis', properties: ['openFile'],
      filters: [{ name: 'Word document', extensions: ['docx'] }]
    })
    if (choice.canceled || !choice.filePaths.length) return store().thesis(id)
    return store().thesis(id, action, choice.filePaths[0])
  })
  app.on('before-quit', () => active.forEach(c => c.abort()))
  ipcMain.handle('studio:pages',async (_,projectId,id) => {
    const { verify } = await projectContext(projectId)
    verify(id)
    return readPages(id)
  })
  ipcMain.handle('studio:pdf',(_,projectId,id) => readProjectPdf(projectId,id))
  ipcMain.handle('studio:notes',(_,id) => studioNotes(id))
  ipcMain.handle('studio:save-note',async (_,note:StudioNote) => {
    const { verify } = await projectContext(note.projectId)
    note.sources.forEach(source => verify(source.articleId))
    return store().saveNote(note)
  })
  ipcMain.handle('studio:delete-note',(_,projectId,id) => store().deleteNote(projectId,id))
  ipcMain.handle('studio:ask',(_,q) => ask(q))
  ipcMain.handle('studio:turns',(_,id) => store().turns(id))
  ipcMain.handle('studio:cancel',(_,id) => active.get(id)?.abort())
  ipcMain.handle('studio:chapters',(_,id) => store().chapters(id))
  ipcMain.handle('studio:save-chapter',async (_,chapter:Chapter,version:boolean) => {
    const { verify } = await projectContext(chapter.projectId)
    chapter.sources.forEach(source => verify(source.articleId))
    return store().saveChapter(chapter,version)
  })
  ipcMain.handle('studio:export-chapters',(_,id) => exportChapters(id))
}
