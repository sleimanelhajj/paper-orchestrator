import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { ReviewOptions } from '../../shared/ipc'
import type { Document, Retrieval, Study } from '../evidence'
import type { Logger } from '../types'
import { hash, saveAtomic } from '../research-cache'
import type { ScholarPaper } from '../scholar'
import type { readContext } from '../context'
import type { SearchEntry } from './discovery'
import type { ReviewSection } from './review-report'

interface Plan {
  planning?: boolean
  brief?: string
  searchFallback?: string
  context?: Awaited<ReturnType<typeof readContext>>
  local: ScholarPaper[]
  queries: string[]
}
interface Selection {
  picked: ScholarPaper[]
  searches: SearchEntry[]
  metrics: { searches: number; screened: number; excluded: number }
}
interface State {
  specialists?: import('./review-specialists').SpecialistProgress
  direction?: { key: string; assignment: import('./review-supervisor').Assignment }
  decisions?: Record<string, { keep: number[]; omit: number[] }>
  thesis?: import('./thesis-synthesis').ThesisProgress
  id: string
  request: string
  plan?: Plan
  selection?: Selection
  queued: number
  closing?: boolean
  draft?: { sections: ReviewSection[]; verified: boolean; sources: string; rejected?: number }
}

const invalid = 'The saved review is incomplete or incompatible. Start a new review.'

async function read<T>(file: string): Promise<T | undefined> {
  const stat = await fs.lstat(file).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  if (!stat) return
  if (!stat.isFile() || stat.size > 32 * 1024 * 1024) throw new Error(invalid)
  try { return JSON.parse(await fs.readFile(file, 'utf8')) as T }
  catch { throw new Error(invalid) }
}

// References from disk can only become links to regular files in this run.
// Never open a source path from the checkpoint to recover article content.
async function checkFile(runDir: string, file: string): Promise<void> {
  if (typeof file !== 'string' || !/^papers\/[^\\/:*?"<>|\x00-\x1f]+\.(?:pdf|txt)$/i.test(file) ||
      !(await fs.lstat(join(runDir, 'papers')).catch(() => null))?.isDirectory() ||
      !(await fs.lstat(join(runDir, file)).catch(() => null))?.isFile()) throw new Error(invalid)
}

/** The manifest and each source have independent atomic writes. A slow download
 * cannot overwrite a newer reading, and finishing one paper never rewrites the
 * extracted text of other papers waiting for analysis. */
export class ReviewCheckpoint {
  private readonly manifest: string
  private readonly items: (Study | Retrieval | undefined)[] = []
  private readonly dir: string
  private pending = Promise.resolve()
  state: State

  constructor(private runDir: string, options: ReviewOptions, checkpointDir?: string) {
    this.dir = checkpointDir ?? runDir
    this.manifest = join(this.dir, '.review-checkpoint.json')
    this.state = { id: randomUUID(), request: hash(JSON.stringify([1, runDir, options])), queued: 0 }
  }

  private file(index: number): string {
    return join(this.dir, '.review-source-' + index + '.json')
  }

  async load(options: ReviewOptions, log: Logger): Promise<void> {
    const state = await read<State>(this.manifest)
    if (!state) return
    const plan = state.plan
    if (state.request !== this.state.request || !plan || !Array.isArray(plan.local) ||
      plan.local.length > options.maxSources ||
      (!options.pdfFolders?.length && !options.libraryScope && plan.local.length > (options.localPdfs?.length ?? 0)) ||
      !Array.isArray(plan.queries) || (options.localOnly && (plan.queries.length || state.selection?.picked?.length)) ||
      !Number.isInteger(state.queued) || state.queued < plan.local.length ||
      state.queued > options.maxSources * 2 || (state.selection &&
        (!Array.isArray(state.selection.picked) || !Array.isArray(state.selection.searches) ||
        state.selection.picked.length > (options.maxSources - plan.local.length) * (options.fullTextOnly ? 2 : 1))) ||
      state.queued > plan.local.length + (state.selection?.picked.length ?? 0)) throw new Error(invalid)
    this.state = state
    const papers = [...plan.local, ...(state.selection?.picked ?? [])]
    for (let i = 0; i < state.queued; i++) {
      const saved = await read<{ id: string; item: Retrieval | Study; reused?: boolean }>(this.file(i))
      if (!saved || saved.id !== state.id) {
        if (i < plan.local.length || (state.draft && !state.closing)) throw new Error(invalid)
        continue
      }
      const { item } = saved
      if ('evidence' in item) {
        const { file, label } = item.evidence
        if (item.paper.title !== papers[i].title || !['Full text', 'Partial text', 'Abstract only'].includes(label)) throw new Error(invalid)
        if (file != null || label !== 'Abstract only') {
          await checkFile(this.runDir, file ?? '')
          log.count?.(saved.reused ? 'reused' : 'analyzed')
        }
      } else if (item.document) {
        if (item.document.paper.title !== papers[i].title || !Array.isArray(item.document.text?.pages)) throw new Error(invalid)
        await checkFile(this.runDir, item.document.file)
      }
      const copy = 'evidence' in item ? item.evidence : item.document
      const attempts = 'evidence' in item ? item.evidence.attempts : item.attempts
      if (copy?.file && i >= plan.local.length && !attempts?.includes('Reused project PDF')) log.count?.('downloaded')
      this.items[i] = item
    }
  }

  async plan(plan: Plan, docs: Document[], privateDir: boolean): Promise<void> {
    this.state.plan = plan
    this.state.queued = docs.length
    for (const [i, document] of docs.entries()) await this.record(i, { document, attempts: ['Attached PDF'] })
    if (privateDir || docs.length) await this.save()
  }

  save(): Promise<void> {
    // Continue can arrive while a replacement batch is being scheduled.
    this.pending = this.pending.then(() => saveAtomic(this.manifest, this.state))
    return this.pending
  }

  async record(index: number, item: Retrieval | Study, reused?: boolean): Promise<void> {
    await saveAtomic(this.file(index), { id: this.state.id, item, reused })
    this.items[index] = item
  }

  saved(index: number): Study | undefined {
    const item = this.items[index]
    return item && 'evidence' in item ? item : undefined
  }

  restore(index: number): Retrieval | undefined {
    const item = this.items[index]
    return item && !('evidence' in item) ? item : undefined
  }

  async clear(): Promise<void> {
    await fs.unlink(this.manifest)
    for (let i = 0; i < this.state.queued; i++) await fs.rm(this.file(i), { force: true })
  }
}
