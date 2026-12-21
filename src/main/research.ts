import { app } from 'electron'
import { join } from 'node:path'
import { ResearchStore } from '../engine/workspace'
import type { ResearchCache } from '../engine/research-cache'
import type { ResearchAction, ResearchResult, Workspace } from '../shared/research'
import { listRuns } from './runs'

let instance: ResearchStore | undefined
const store = (): ResearchStore => instance ??= new ResearchStore(join(app.getPath('userData'), 'research'))

export async function getWorkspace(): Promise<Workspace> {
  return store().sync(await listRuns())
}

export const readPages = (id: string) => store().pages(id)
export const getPaper = (id: string) => store().getPaper(id)
export const readProjectPdf = (projectId: string, id: string) => store().readPdf(projectId, id)
export async function addRecords(projectId: string, papers: import('../engine/scholar').ScholarPaper[]) {
  return store().addRecords(projectId, papers)
}
export const saveResult = (result: ResearchResult) => store().saveResult(result)
export async function cacheForRun(projectId: string, provider: string, model: string, allProjects = false): Promise<ResearchCache> {
  await getWorkspace()
  return store().cacheFor(projectId, provider + '/' + model, allProjects)
}

let recovering: AbortController | undefined
export function cancelRecovery(): void { recovering?.abort() }
export async function updateResearch(action: ResearchAction): Promise<Workspace> {
  const ctl = new AbortController()
  if (action.type === 'linkFolders' || action.type === 'retry' || action.type === 'import' || action.type === 'attach') {
    if (recovering) throw new Error('Another paper is being saved.')
    recovering = ctl
  }
  try {
    return await store().update(action, ctl.signal)
  } finally {
    if (recovering === ctl) recovering = undefined
  }
}
