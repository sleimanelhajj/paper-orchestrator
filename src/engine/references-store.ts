import { promises as fs } from 'node:fs'
import type { LabelChange, ReferenceDetails } from '../shared/references'
import { saveAtomic } from './research-cache'

interface ProjectIndex { projectId: string; details: ReferenceDetails[] }

export function labelReferences(details: ReferenceDetails[], change: LabelChange): void {
  const { kind, value, remove, ids } = change
  if (!['collections', 'tags'].includes(kind) || typeof value !== 'string' || !value.trim() ||
    /[\x00-\x1f]/.test(value) || value.length > 100 || typeof remove !== 'boolean') {
    throw new Error('Choose a collection or tag of up to 100 characters.')
  }
  const existing = new Map(details.map(item => [item.id, item]))
  const label = value.trim()
  const match = (s: string): boolean => s.toLowerCase() === label.toLowerCase()
  const canonical = details.flatMap(d => d[kind]).find(match) || label
  for (const id of new Set(ids)) {
    const record = existing.get(id) ?? { id, collections: [], tags: [] }
    if (remove) record[kind] = record[kind].filter(s => !match(s))
    else if (!record[kind].some(match)) record[kind].push(canonical)
    if (!existing.has(id)) details.push(record)
  }
}

export function mergeReferences(details: ReferenceDetails[], incoming: ReferenceDetails[]): void {
  const index = new Map(details.map(d => [d.id, d]))
  for (const item of incoming) {
    const previous = index.get(item.id)
    if (!previous) {
      details.push(item)
      index.set(item.id, item)
    } else {
      const tags = [...new Set([...previous.tags, ...item.tags])]
      const { collections } = previous
      Object.assign(previous, Object.fromEntries(Object.entries(item).filter(([, value]) => !!value)), { tags, collections })
    }
  }
}

export class ReferenceStore {
  private pending = Promise.resolve()
  constructor(private file: string) {}

  edit(projectId: string, update?: (details: ReferenceDetails[]) => void): Promise<ReferenceDetails[]> {
    const task = this.pending.then(async () => {
      const content = await fs.readFile(this.file, 'utf8').catch(error => {
        if (error.code === 'ENOENT') return '[]'
        throw error
      })
      const projects: ProjectIndex[] = JSON.parse(content)
      const record = projects.find(p => p.projectId === projectId) ?? { projectId, details: [] }
      if (update) {
        update(record.details)
        if (!projects.includes(record)) projects.push(record)
        await saveAtomic(this.file, projects)
      }
      return record.details
    })
    this.pending = task.then(() => {}, () => {})
    return task
  }
}
