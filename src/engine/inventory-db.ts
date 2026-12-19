import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { Article } from '../shared/research'
import type { PaperInventory } from '../shared/inventory'
import { hash, saveAtomic } from './research-cache'

export const fingerprint = (a: Article): string => hash(JSON.stringify([1,a.id,a.title,a.file,a.access,a.abstract,a.total]))
type RecordState = 'existing' | 'pending' | 'failed' | 'saved' | 'unavailable'
interface Entry { signature: string; state: RecordState; error?: string }
interface Index {
  schema: 1
  enabled: boolean
  articles: Record<string, Entry>
}

/**
 * One local catalogue shared by all projects. The durable queue lives in the same
 * index as the article fingerprints. Claims and quotes are stored per article so
 * importing a single new PDF does not rewrite every saved passage.
 */
export class InventoryDatabase {
  private pending = Promise.resolve()
  private file: string
  private data?: Index
  private record = (id:string) => join(this.root,'articles',hash(id)+'.json')
  constructor(private root: string) { this.file = join(root,'catalogue.json') }

  private commit<T>(mutate: (data:Index) => Promise<{result:T;changed:boolean}>): Promise<T> {
    const task = this.pending.then(async () => {
      if (!this.data) {
        const raw = await fs.readFile(this.file,'utf8').catch((e:NodeJS.ErrnoException) => {
          if (e.code !== 'ENOENT') throw e
          return ''
        })
        if (raw) {
          const data = JSON.parse(raw)
          if (data?.schema !== 1 || !data.articles || typeof data.enabled !== 'boolean') throw new Error('Cannot read the inventory index.')
          this.data = data
        }
      }
      const next: Index = this.data ? { ...this.data, articles:{ ...this.data.articles } } : { schema:1,enabled:true,articles:{} }
      const {result,changed} = await mutate(next)
      if (changed || !this.data) await saveAtomic(this.file,next)
      this.data = next
      return result
    })
    this.pending = task.then(() => {},() => {})
    return task
  }

  observe(articles: Article[]): Promise<boolean> {
    return this.commit(async data => {
      let changed = false
      const initial = !this.data
      for (const paper of articles) {
        const signature = fingerprint(paper)
        if (data.articles[paper.id]?.signature === signature) continue
        // The upgrade is silent for pre-existing papers. Explicit backfill is always available.
        const readable = paper.file || paper.abstract.trim()
        const state = !readable ? 'unavailable' : initial || !data.enabled ? 'existing' : 'pending'
        data.articles[paper.id] = {signature,state}
        changed = true
      }
      return { result:changed,changed }
    })
  }

  configure(enabled: boolean): Promise<void> {
    return this.commit(async data => {
      data.enabled = enabled
      return {result:undefined,changed:true}
    })
  }

  async state() {
    await this.pending
    const entries = Object.entries(this.data?.articles ?? {})
    return { enabled:this.data?.enabled ?? true,
      pending:entries.filter(([,r]) => r.state === 'pending').map(([id]) => id),
      failed:entries.filter(([,r]) => r.state === 'failed').map(([articleId,r]) => ({articleId,message:r.error ?? 'Indexing failed.'})) }
  }

  /** Ignore an outdated extraction if the user attached a better copy during reading. */
  finish(a:Article,result:PaperInventory | undefined,error?: string): Promise<boolean> {
    return this.commit(async data => {
      const signature = fingerprint(a)
      const previous = data.articles[a.id]
      if (!previous || previous.signature !== signature) return {result:false,changed:false}
      if (result) {
        if (result.articleId !== a.id) throw new Error('Paper record mismatch.')
        await saveAtomic(this.record(a.id),{signature,result})
      }
      data.articles[a.id] = { signature, state:!result ? 'failed' : result.status === 'unavailable' ? 'unavailable' : 'saved',error }
      return {result:true,changed:true}
    })
  }

  async read(a:Article): Promise<PaperInventory | undefined> {
    await this.pending
    const signature = fingerprint(a)
    if (this.data?.articles[a.id]?.signature !== signature) return
    try {
      const entry = JSON.parse(await fs.readFile(this.record(a.id),'utf8'))
      if (entry.signature === signature && entry.result?.articleId === a.id && Array.isArray(entry.result.items)) return entry.result
    } catch (e) { if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') throw new Error('Could not read the saved extraction. Refresh this paper.') }
  }
}
