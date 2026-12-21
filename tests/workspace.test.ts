import { promises as fs } from 'node:fs'
import { join, relative, basename, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ResearchStore } from '../src/engine/workspace'
import { ResearchCache, hash } from '../src/engine/research-cache'
import { DEFAULT_PROJECT } from '../src/shared/research'
import type { RunSummary } from '../src/shared/ipc'
import type { ScholarPaper } from '../src/engine/scholar'
import type { Document, Evidence } from '../src/engine/evidence'

const paper: ScholarPaper = {
  title: 'The catalogue study', authors: ['A. Example'], year: 2024, abstract: 'Abstract for the catalogue study.',
  doi: '10.1234/cat', citationCount: 1, source: 'openalex', venue: 'Library proceedings'
}
const signal = new AbortController().signal
const page = 'Cataloguers indexed two library collections and compared access times. They recorded the duration of each query and checked which publications the catalogue returned.'
// A self-contained PDF with a single extractable page. Exercise the real PDF worker.
function pdf(): Buffer {
  const body = 'BT /F 6 Tf 24 720 Td (' + page + ') Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Title (The catalogue study) /Author (A. Example) >>'
  ]
  let data = '%PDF-1.4\n'
  const entries = objects.map((obj, i) => {
    const start = data.length
    data += (i + 1) + ' 0 obj\n' + obj + '\nendobj\n'
    return String(start).padStart(10, '0') + ' 00000 n \n'
  })
  const start = data.length
  data += 'xref\n0 7\n0000000000 65535 f \n' + entries.join('') +
    'trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n' + start + '\n%%EOF\n'
  return Buffer.from(data)
}

let sandbox: string
let library: string
let store: ResearchStore
let run: RunSummary
let save: (name: string, data: unknown) => Promise<void>
beforeEach(async () => {
  sandbox = await fs.mkdtemp(join(tmpdir(), 'po-research-'))
  library = join(sandbox, 'library')
  store = new ResearchStore(library)
  run = { runId: 'run-1', runDir: join(sandbox, 'original'), title: 'Study', startedAt: 10, kind: 'review', status: 'done' }
  await fs.mkdir(join(run.runDir, 'papers'), { recursive: true })
  save = (name, data) => fs.writeFile(join(run.runDir, name), JSON.stringify(data))
})
afterEach(async () => { await fs.rm(sandbox, { recursive: true, force: true }) })

describe('research workspace', () => {
  it('keeps the original paper ID when finishing a review that saved an early reading in 0.8.0', async () => {
    const short = { ...paper, title: 'CatLog', doi: undefined }
    const [saved] = await store.addRecords(DEFAULT_PROJECT, [short])
    const index = join(library, 'workspace.json')
    const legacy = JSON.parse(await fs.readFile(index, 'utf8'))
    legacy.articles[0].runs = [{ id: run.runId, title: run.title, projectId: DEFAULT_PROJECT }]
    await fs.writeFile(index, JSON.stringify(legacy))
    await save('sources.json', [{ id: 1, paper: short, evidence: { label: 'Abstract only' } }])
    await save('claims.json', [{ paragraphs: [{ text: 'A comparison.', sources: [1] }] }])
    const upgraded = new ResearchStore(library)
    const during = await upgraded.sync([{ ...run, status: 'running' }])
    expect(during.articles.map(a => a.id)).toEqual([saved.id])
    expect(during.claims).toEqual([])
    const complete = await upgraded.sync([run, run])
    expect(complete.articles.map(a => a.id)).toEqual([saved.id])
    expect(complete.articles[0].runs).toHaveLength(1)
    expect(complete.claims).toEqual([{ runId: run.runId, text: 'A comparison.', ids: [saved.id] }])
  })

  it('indexes only finished sources once, resolves stable citation IDs and preserves copies after the run moves', async () => {
    await fs.writeFile(join(run.runDir, 'papers/study.txt'), page)
    await save('sources.json', [
      { id: 5, paper, evidence: { file: 'papers/study.txt', label: 'Full text', notes: 'Comparison notes' } },
      { id: 9, paper: { ...paper, title: 'Other study', doi: '10.1234/other' }, evidence: { label: 'Abstract only' } }
    ])
    await save('excluded.json', [{ paper: { ...paper, title: 'Excluded record', doi: '10.1234/extra' }, evidence: { reason: 'No open link' } }])
    await save('claims.json', [{ paragraphs: [{ text: 'A comparison.', sources: [9, 5, 9, 404], support: [
      { source: 9, location: 'Abstract', quote: 'Cited passage from the second paper.' },
      { source: 404, location: 'Page 1', quote: 'A missing document.' }
    ] }] }])
    expect((await store.sync([{ ...run, status: 'running' }])).articles).toEqual([])
    const { articles, claims } = await store.sync([run, run])
    expect(articles).toHaveLength(3)
    const [book, second, excluded] = articles
    expect(book.runs).toEqual([{ id: run.runId, title: run.title, notes: 'Comparison notes', projectId: DEFAULT_PROJECT }])
    expect(excluded.reason).toBe('No open link')
    expect(claims).toEqual([{ runId: run.runId, text: 'A comparison.', ids: [second.id, book.id],
      passages: [{ articleId: second.id, location: 'Abstract', text: 'Cited passage from the second paper.' }] }])
    expect(basename(book.file!)).toBe('The catalogue study.txt')
    expect(relative(library, book.file!).startsWith('..')).toBe(false)
    await fs.rename(run.runDir, join(sandbox, 'moved'))
    const reopened = new ResearchStore(library)
    const restored = await reopened.sync([run])
    expect(restored.articles).toEqual(articles)
    expect(restored.claims).toEqual(claims)
    expect(await reopened.pages(book.id)).toEqual([{ articleId: book.id, location: 'Article text', text: page }])
    await fs.unlink(book.file!)
    const missing = (await reopened.sync([])).articles[0]
    expect(missing.access).toBe('Abstract only')
    expect(missing.file).toBeUndefined()
    expect((await reopened.pages(book.id))[0]).toMatchObject({ location: 'Abstract', text: paper.abstract })
  })

  it('reads legacy records and Markdown citations, retaining a single DOI across runs', async () => {
    await save('evidence.json', [{ title: paper.title, origin: 'web', file: 'papers/unavailable.pdf', label: 'Full text' }])
    const first = (await store.sync([run])).articles[0]
    expect(first.access).toBe('Missing')
    expect(first.file).toBeUndefined()
    await save('sources.json', [{ id: 4, paper, evidence: { label: 'Abstract only' } }])
    await fs.writeFile(join(run.runDir, 'review.md'), '# Review\n\nA &amp; B [4]\n\n## References\n\nReference [4]\n')
    const next = { ...run, runId: 'second' }
    const saved = await store.sync([next])
    expect(saved.articles[0]).toMatchObject({ id: first.id, access: 'Abstract only', doi: paper.doi })
    expect(saved.claims).toEqual([{ runId: next.runId, ids: [first.id], text: 'A & B' }])
    await save('sources.json', [{ id: 1, paper: { ...paper, title: 'Alternate title', doi: paper.doi?.toUpperCase() } }])
    const last = await store.sync([{ ...run, runId: 'third' }])
    expect(last.articles).toHaveLength(1)
    expect(last.articles[0].runs).toHaveLength(3)
  })

  it('keeps project membership and memory independent until shared, verifies file content and retains updates', async () => {
    const created = await store.update({ type: 'project', name: 'Thesis', memory: 'Compare methods' }, signal)
    const projectId = created.projects[1].id
    await fs.writeFile(join(run.runDir, 'papers/item.pdf'), pdf())
    await save('sources.json', [{ id: 1, paper, evidence: { file: 'papers/item.pdf', label: 'Full text', total: 1, pages: 1 } }])
    const [book] = (await store.sync([{ ...run, projectId }])).articles
    expect(book.projects).toEqual([projectId])
    const cache = await store.cacheFor(projectId, 'model')
    const other = await store.cacheFor(DEFAULT_PROJECT, 'model')
    expect(await other.existing(paper, signal)).toBeUndefined()
    expect((await cache.existing(paper, signal))?.text.pages).toEqual([page])
    expect((await store.pages(book.id))[0]).toMatchObject({ location: 'Page 1', text: page })
    await expect(store.cacheFor('fake', 'model')).rejects.toThrow(/project/i)
    await Promise.all([
      store.update({ type: 'share', ids: [book.id, book.id], projectId: DEFAULT_PROJECT }, signal),
      store.update({ type: 'star', id: book.id, value: true }, signal)
    ])
    const db = await new ResearchStore(library).sync([])
    expect(db.articles[0]).toMatchObject({ starred: true, projects: [projectId, DEFAULT_PROJECT] })
    expect(db.projects.map(p => p.memory)).toEqual(['', 'Compare methods'])
    const shared = await store.cacheFor(DEFAULT_PROJECT, 'model')
    expect(shared.attached(book.file!, hash(pdf()))?.doi).toBe(paper.doi)
    await fs.appendFile(book.file!, 'modified')
    expect(await shared.existing(paper, signal)).toBeUndefined()
    await expect(store.pages(book.id)).rejects.toThrow(/changed on disk/i)
  })

  it('deduplicates imports by bytes and supports attaching a missing copy without replacing another article', async () => {
    const a = join(sandbox, 'one.pdf')
    const b = join(sandbox, 'two.pdf')
    await fs.writeFile(a, pdf())
    await fs.copyFile(a, b)
    await save('sources.json', [
      { id: 1, paper, evidence: { label: 'Abstract only' } },
      { id: 2, paper: { ...paper, doi: '10.1234/different' }, evidence: { label: 'Abstract only' } }
    ])
    const [first, second] = (await store.sync([run])).articles
    const result = await store.update({ type: 'attach', id: first.id, file: a }, signal)
    expect(result.articles[0]).toMatchObject({ id: first.id, doi: paper.doi, access: 'Full text', total: 1, pages: 1 })
    await expect(store.update({ type: 'attach', id: second.id, file: b }, signal)).rejects.toThrow(/already attached/i)
    const same = await store.update({ type: 'import', files: [a, b], projectId: DEFAULT_PROJECT }, signal)
    expect(same.articles).toHaveLength(2)
    expect(same.articles[1].file).toBeUndefined()
    expect(await fs.readFile(a)).toEqual(pdf())
  })

  it('ignores escaping paths, unsupported files and redirected paper directories', async () => {
    const outside = join(sandbox, 'unrelated.txt')
    await fs.writeFile(outside, 'Unrelated content')
    await fs.writeFile(join(run.runDir, 'papers/script.js'), 'Unrelated script')
    const files = ['papers/../../unrelated.txt', 'papers/..\\..\\unrelated.txt', outside, 'papers/script.js']
    await save('evidence.json', files.map((file, i) => ({ title: 'Record number ' + i, file, label: 'Full text' })))
    const first = await store.sync([run])
    expect(first.articles).toHaveLength(4)
    expect(first.articles.every(a => a.access === 'Missing' && !a.file)).toBe(true)
    const linked = join(sandbox, 'linked')
    await fs.mkdir(linked)
    await fs.copyFile(outside, join(run.runDir, 'unrelated.txt'))
    await fs.symlink(run.runDir, join(linked, 'papers'), process.platform === 'win32' ? 'junction' : 'dir')
    try {
      await fs.writeFile(join(linked, 'evidence.json'), JSON.stringify([{ title: 'Redirected', file: 'papers/unrelated.txt' }]))
      const db = await store.sync([{ ...run, runDir: linked, runId: 'linked' }])
      expect(db.articles.at(-1)?.file).toBeUndefined()
    } finally { await fs.unlink(join(linked, 'papers')) }
    expect(await fs.readFile(outside, 'utf8')).toBe('Unrelated content')
  })

  it('does not load library articles through a linked digest directory or redirected index entry', async () => {
    await fs.writeFile(join(run.runDir, 'papers/study.txt'), page)
    await save('sources.json', [{ id: 1, paper, evidence: { file: 'papers/study.txt', label: 'Full text' } }])
    const [book] = (await store.sync([run])).articles
    const dir = dirname(book.file!)
    const target = join(sandbox, 'relocated')
    await fs.rename(dir, target)
    await fs.symlink(target, dir, process.platform === 'win32' ? 'junction' : 'dir')
    try {
      expect((await store.sync([])).articles[0].file).toBeUndefined()
      expect((await store.pages(book.id))[0].location).toBe('Abstract')
    } finally { await fs.unlink(dir) }
    const index = join(library, 'workspace.json')
    const db = JSON.parse(await fs.readFile(index, 'utf8'))
    db.articles[0].file = join(target, basename(book.file!))
    await fs.writeFile(index, JSON.stringify(db))
    expect((await store.sync([])).articles[0].file).toBeUndefined()
    expect((await store.pages(book.id))[0].location).toBe('Abstract')
  })

  it('preserves an unreadable workspace index instead of overwriting it', async () => {
    await fs.mkdir(library)
    const index = join(library, 'workspace.json')
    await fs.writeFile(index, '{broken')
    await expect(store.sync([])).rejects.toThrow(/research index/i)
    expect(await fs.readFile(index, 'utf8')).toBe('{broken')
  })
})

describe('cached evidence', () => {
  it('shares analysis by matching source, question and model while updating the destination path', async () => {
    const doc: Document = { paper, file: 'papers/a.pdf', text: { author: 'Researcher', title: paper.title, total: 1, clipped: false, pages: [page] } }
    const read = vi.fn(async (): Promise<Evidence> => ({ label: 'Full text', notes: 'A comparison', file: doc.file }))
    const first = new ResearchCache(library, 'first')
    expect((await first.notes(doc, 'Question?', read)).reused).toBe(false)
    const same = new ResearchCache(library, 'first')
    const moved = await same.notes({ ...doc, file: 'papers/b.pdf' }, 'Question?', read)
    expect(moved).toMatchObject({ reused: true, evidence: { file: 'papers/b.pdf', notes: 'A comparison' } })
    expect((await same.notes(doc, 'Different?', read)).reused).toBe(false)
    expect((await same.notes({ ...doc, text: { ...doc.text, pages: ['A different page.'] } }, 'Question?', read)).reused).toBe(false)
    expect((await new ResearchCache(library, 'other').notes(doc, 'Question?', read)).reused).toBe(false)
    expect(read).toHaveBeenCalledTimes(4)
  })
})

describe('linked paper folders for analysis', () => {
  it('indexes nested papers once, reports bad files and rescans without removing Library copies', async () => {
    const papers = join(sandbox,'group')
    const nested = join(papers, 'nested')
    await fs.mkdir(nested,{recursive:true})
    await fs.writeFile(join(papers,'article.PDF'),pdf())
    await fs.writeFile(join(nested,'duplicate.pdf'),pdf())
    await fs.writeFile(join(papers,'invalid.pdf'),'bad file')
    await fs.writeFile(join(papers,'notes.txt'),'ignore this')
    const action = { type:'linkFolders', projectId:DEFAULT_PROJECT, paths:[papers,nested,papers] } as const
    const first = await store.update({...action,paths:[...action.paths]},signal)
    expect(first.articles).toHaveLength(1)
    const book = first.articles[0]
    expect((await store.pages(book.id))[0].text).toContain('Cataloguers')
    const links = first.projects[0].paperFolders!
    expect(links).toHaveLength(2)
    expect(links[0]).toMatchObject({ids:[book.id],skipped:1})
    expect(links[0].problems[0]).toContain('invalid.pdf')
    expect(links[1]).toMatchObject({ids:[book.id],skipped:0})
    await fs.unlink(join(nested,'duplicate.pdf'))
    const later = await new ResearchStore(library).update({...action,paths:[nested]},signal)
    expect(later.projects[0].paperFolders![0].ids).toEqual([])
    expect(later.projects[0].paperFolders![1].ids).toEqual([book.id])
    const updated = await store.update({type:'unlinkFolder',projectId:DEFAULT_PROJECT,path:papers},signal)
    expect(updated.projects[0].paperFolders).toHaveLength(1)
    expect(updated.articles).toEqual(first.articles)
    expect(await fs.readFile(join(papers,'article.PDF'))).toEqual(pdf())
  })

  it('rejects invalid paths and cancelled scans, isolating links by project', async () => {
    const {projects} = await store.update({type:'project',name:'Second',memory:''},signal)
    const action = {type:'linkFolders' as const, projectId:projects[1].id, paths:[run.runDir]}
    await expect(store.update({...action,paths:['relative']},signal)).rejects.toThrow('full path')
    await expect(store.update({...action,paths:[join(sandbox,'missing')]},signal)).rejects.toThrow('Cannot scan')
    await expect(store.update(action,AbortSignal.abort())).rejects.toThrow()
    await fs.writeFile(join(run.runDir,'new.pdf'),pdf())
    const saved = await store.update(action,signal)
    expect(saved.projects[0].paperFolders).toBeUndefined()
    expect(saved.projects[1].paperFolders![0].ids).toEqual([saved.articles[0].id])
    expect(saved.articles[0].projects).toEqual([projects[1].id])
  })
})
