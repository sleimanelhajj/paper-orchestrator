import { app } from 'electron'
import { join } from 'node:path'
import { ResearchStore } from '../engine/workspace'
import type { ResearchCache } from '../engine/research-cache'
import type { ResearchAction, ResearchResult, Workspace } from '../shared/research'
import { listRuns } from './runs'

let instance: ResearchStore | undefined
let observer: ((articles: Workspace['articles']) => Promise<void>) | undefined
export function onLibraryUpdate(listener: NonNullable<typeof observer>): void { observer = listener }
const store = (): ResearchStore => instance ??= new ResearchStore(join(app.getPath('userData'), 'research'))

export async function getWorkspace(): Promise<Workspace> {
  const view = await store().sync(await listRuns())
  await observer?.(view.articles)
  return view
}

export const readPages = (id: string) => store().pages(id)
export async function ingestReading(run: import('../shared/ipc').RunSummary, study: import('../engine/evidence').Study) {
  const added = await store().ingestReading(run,study)
  await observer?.(added)
}
export const getPaper = (id: string) => store().getPaper(id)
export const readProjectPdf = (projectId: string, id: string) => store().readPdf(projectId, id)
export async function addRecords(projectId: string, papers: import('../engine/scholar').ScholarPaper[]) {
  const records = await store().addRecords(projectId, papers)
  await observer?.(records)
  return records
}
export const saveResult = (result: ResearchResult) => store().saveResult(result)
export async function cacheForRun(projectId: string, provider: string, model: string): Promise<ResearchCache> {
  await getWorkspace()
  return store().cacheFor(projectId, provider + '/' + model)
}

let recovering: AbortController | undefined
export function cancelRecovery(): void { recovering?.abort() }
export async function updateResearch(action: ResearchAction): Promise<Workspace> {
  const ctl = new AbortController()
  if (action.type === 'retry' || action.type === 'import' || action.type === 'attach') {
    if (recovering) throw new Error('Another paper is being saved.')
    recovering = ctl
  }
  try {
    const view = await store().update(action, ctl.signal)
    await observer?.(view.articles)
    return view
  } finally {
    if (recovering === ctl) recovering = undefined
  }
}
