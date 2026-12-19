import { afterEach, beforeEach, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Article } from '../src/shared/research'
import type { PaperInventory } from '../src/shared/inventory'
import type { RunSummary } from '../src/shared/ipc'
import { InventoryDatabase } from '../src/engine/inventory-db'
import { ResearchStore } from '../src/engine/workspace'

const book: Article = { id:'abc',title:'A catalogue study',abstract:'A record is available.',authors:[],venue:'',year:2026,
  projects:['general'],origin:'web',access:'Abstract only',addedAt:1,starred:false,runs:[] }
const result: PaperInventory = { articleId:book.id,status:'abstract',readPages:0,totalPages:0,items:[] }
let root: string
let db: InventoryDatabase
beforeEach(async () => {
  root = await fs.mkdtemp(join(tmpdir(),'po-db-'))
  db = new InventoryDatabase(root)
})
afterEach(async () => { await fs.rm(root,{recursive:true,force:true}) })

it('leaves a pre-upgrade library for explicit backfill, persists additions and ignores project sharing',async () => {
  await db.observe([book])
  expect((await db.state()).pending).toEqual([])
  const incoming = { ...book,id:'paper2' }
  await db.observe([book,incoming])
  db = new InventoryDatabase(root)
  await db.observe([{...incoming,projects:['general','second']}])
  expect((await db.state()).pending).toEqual(['paper2'])
  await db.finish(incoming,{...result,articleId:'paper2'})
  expect(await db.observe([{...incoming,starred:true}])).toBe(false)
  expect(await db.read(incoming)).toMatchObject({articleId:'paper2'})
})

it('preserves queue on restart, rejects stale results and retries after full text replaces an abstract',async () => {
  await db.observe([])
  await db.observe([book])
  const full: Article = {...book,access:'Full text',file:'file.pdf'}
  await db.observe([full])
  expect(await db.finish(book,result)).toBe(false)
  expect((await db.state()).pending).toEqual([book.id])
  await db.finish(full,undefined,'Provider busy')
  expect((await db.state()).failed[0].message).toEqual('Provider busy')
  await db.finish(full,{ ...result,status:'full',readPages:1,totalPages:1 })
  db = new InventoryDatabase(root)
  await db.observe([full])
  expect((await db.state()).failed).toEqual([])
  expect((await db.read(full))?.status).toBe('full')
  expect(await db.read(book)).toBeUndefined()
})

it('persists the opt-out and avoids queueing papers until they have readable evidence',async () => {
  await db.observe([])
  await db.configure(false)
  db = new InventoryDatabase(root)
  await db.observe([book])
  expect(await db.state()).toMatchObject({enabled:false,pending:[]})
  await db.configure(true)
  await db.observe([{ ...book,id:'next',abstract:'' }])
  expect((await db.state()).pending).toEqual([])
  await db.observe([{ ...book,id:'next' }])
  expect((await db.state()).pending).toEqual(['next'])
})

it.each([{title:'A study of catalogue retrieval',doi:'10.1000/abc'}, {title:'CatLog',doi:undefined}])('merges a reading of $title with the final review and claims', async ({title,doi}) => {
  const store = new ResearchStore(join(root,'research'))
  const run: RunSummary = { runId:'one', title:'Review', runDir:root, status:'running',startedAt:5,kind:'review' }
  const reading = {paper:{source:'s2' as const,title,doi,year:2026,
    abstract:'An abstract.',venue:'Journal',authors:[],citationCount:0},evidence:{label:'Abstract only' as const}}
  const early = await store.ingestReading(run,reading)
  expect(early).toHaveLength(1)
  expect((await store.sync([run])).articles).toHaveLength(1)
  await fs.writeFile(join(root,'sources.json'),JSON.stringify([{id:1,...reading}]))
  await fs.writeFile(join(root,'claims.json'),JSON.stringify([{paragraphs:[{text:'A claim.',sources:[1]}]}]))
  const final = await store.sync([{...run,status:'done'}])
  expect(final.articles).toHaveLength(1)
  expect(final.claims[0].ids).toEqual([early[0].id])
  expect(final.articles[0].runs).toHaveLength(1)
})
