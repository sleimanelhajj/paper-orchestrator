import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import type { Alert, Decision, Frequency, MonitorView, Protocol, Revision } from '../shared/monitor'
import type { Article } from '../shared/research'
import { keywordQuery } from './indexes'
import { recentOpenAlex, type ScholarPaper } from './scholar'
import { saveAtomic } from './research-cache'
import { matchPaper, screen, summarize } from './screening'

const day = 86400000
export interface Watch {
  id: string
  query: string
  frequency: Frequency
  checked?: number
  attempted?: number
  error?: string
  records: { id: string; paper: ScholarPaper; hidden?: boolean }[]
}
export interface ProjectMonitor {
  projectId: string
  protocol: Protocol
  decisions: Decision[]
  alerts: Watch[]
  revisions: Revision[]
}

export function schedule(value: Frequency): Frequency {
  if (!['manual', 'daily', 'weekly'].includes(value)) throw new Error('Choose a valid schedule.')
  return value
}

export function createAlert(input: string, frequency: Frequency): Watch {
  const query = typeof input === 'string' && keywordQuery(input)
  if (!query || /(?:password|api[-_ ]?key|access[-_ ]?token)\s*[:=]/i.test(query))
    throw new Error('Use public keywords, up to 220 characters. Omit links, personal information and file names.')
  return { query, frequency: schedule(frequency), id: randomUUID(), records: [] }
}

export function due(alert: Watch, now: number): boolean {
  return alert.frequency !== 'manual' && (!alert.attempted || now - alert.attempted >= 3600000) &&
    (!alert.checked || now - alert.checked >= day * (alert.frequency === 'daily' ? 1 : 7))
}

export async function searchAlert(alert: Watch, signal: AbortSignal, now = Date.now(), lookup = recentOpenAlex): Promise<ScholarPaper[]> {
  // Recheck a week of overlap for indexing delay. Missed schedules catch up on launch.
  const since = alert.checked ? Math.min(now, alert.checked) - 7 * day : now - 90 * day
  const date = (time: number): string => new Date(time).toISOString().slice(0, 10)
  const query = createAlert(alert.query, alert.frequency).query
  return lookup(query, date(since), date(now), signal)
}

export function receive(alert: Watch, hits: ScholarPaper[] | undefined, articles: Article[], now: number): number {
  alert.attempted = now
  if (!hits) {
    alert.error = 'Could not reach OpenAlex. Check your connection and try again.'
    return 0
  }
  alert.checked = now
  alert.error = undefined
  let added = 0
  for (const paper of hits) {
    if (!paper.title.trim() || alert.records.some(r => matchPaper(r.paper, paper)) || articles.some(a => matchPaper(a, paper))) continue
    alert.records.unshift({ id: randomUUID(), paper })
    added++
  }
  return added
}

export function view(project: ProjectMonitor, articles: Article[]): MonitorView {
  const rows = screen(articles, project.decisions)
  const alerts: Alert[] = project.alerts.map(({ records, attempted: _, ...alert }) => ({
    ...alert, matches: records.filter(r => !r.hidden && !articles.some(a => matchPaper(a, r.paper)))
      .map(({ id, paper: { title, venue, doi, abstract, year, publicationDate } }) => ({ id, title, venue, doi, abstract, year, publicationDate }))
  }))
  return { rows, flow: summarize(rows), alerts, protocol: project.protocol, revisions: project.revisions }
}

/** Serialize short disk transactions. Provider and index calls happen outside
 * the lock so a slow scheduled search cannot overwrite screening decisions. */
export class MonitorStore {
  private pending = Promise.resolve()
  constructor(private file: string) {}

  async all(): Promise<ProjectMonitor[]> {
    try {
      if (!(await fs.lstat(this.file)).isFile()) throw new Error()
      const db = JSON.parse(await fs.readFile(this.file, 'utf8'))
      if (!Array.isArray(db) || db.some(p => typeof p?.projectId !== 'string' || !p.protocol ||
        !Array.isArray(p.decisions) || !Array.isArray(p.alerts) || !Array.isArray(p.revisions))) throw new Error()
      return db
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw new Error('Could not read saved review settings. The original file was left untouched.')
    }
  }

  async get(projectId: string): Promise<ProjectMonitor> {
    return (await this.all()).find(p => p.projectId === projectId) ??
      { projectId, protocol: { include: '', exclude: '' }, decisions: [], revisions: [], alerts: [] }
  }

  async edit(projectId: string, fn: (p: ProjectMonitor) => void): Promise<void> {
    const task = this.pending.then(async () => {
      const db = await this.all()
      let project = db.find(p => p.projectId === projectId)
      if (!project) {
        project = { projectId, protocol: { include: '', exclude: '' }, decisions: [], revisions: [], alerts: [] }
        db.push(project)
      }
      fn(project)
      await saveAtomic(this.file, db)
    })
    this.pending = task.catch(() => {})
    return task
  }
}
