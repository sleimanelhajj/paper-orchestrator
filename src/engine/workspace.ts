import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { tmpdir } from 'node:os'
import type { RunSummary } from '../shared/ipc'
import { DEFAULT_PROJECT, type Article, type Claim, type Passage, type ResearchAction, type ResearchResult, type Workspace } from '../shared/research'
import { pdfFileTitle, resolveCopies, retrieve, type Evidence } from './evidence'
import { headerDoi, matchesDownloadedPaper } from './agents/review-grounding'
import { MAX_PDF, readLocalPdf, type PdfText } from './pdf'
import { canonicalDoi, sameWork, normalizeTitle, type ScholarPaper } from './scholar'
import { hash, ResearchCache, saveAtomic } from './research-cache'
import { folderKey, reviewPaths, scanPdfFolders } from './review-pdfs'
import type { PaperFolder } from '../shared/research'
import type { Logger } from './types'

interface Book extends Article {
  paper: ScholarPaper
  digest?: string
}
interface Catalogue extends Workspace {
  articles: Book[]
  indexed: string[]
}

const silent: Logger = { info() {}, warn() {}, stage() {}, error() {} }
const label = (a: Article): Article['access'] => a.abstract ? 'Abstract only' : 'Missing'
const clean = (t: unknown): string => typeof t === 'string' ? t.trim() : ''
const sameDoi = (a: string, b: string): boolean => (canonicalDoi(a) ?? a.trim()).toLowerCase() === (canonicalDoi(b) ?? b.trim()).toLowerCase()
function match(book: Book, paper: ScholarPaper): boolean {
  const { doi, title, authors, year } = book
  // Older web runs stored only a title. Enrich that placeholder once.
  if (book.origin === 'web' && !doi && !year && !authors.length && !book.abstract && !book.file &&
      normalizeTitle(title).length > 10 && title === paper.title) return true
  return sameWork({ ...book.paper, doi, title, authors, year }, paper)
}
async function array(file: string): Promise<any[]> {
  try {
    const result = JSON.parse(await fs.readFile(file, 'utf8'))
    return Array.isArray(result) ? result : []
  } catch { return [] }
}

function makeBook(raw: Partial<ScholarPaper>, projectId: string, addedAt: number): Book {
  const paper: ScholarPaper = {
    ...raw, title: clean(raw.title), source: raw.source ?? 'local',
    authors: Array.isArray(raw.authors) ? raw.authors.map(clean).filter(Boolean) : [],
    year: typeof raw.year === 'number' ? raw.year : null,
    doi: clean(raw.doi) || undefined, venue: clean(raw.venue), abstract: clean(raw.abstract),
    pdfUrls: Array.isArray(raw.pdfUrls) ? raw.pdfUrls.map(clean).filter(Boolean) : [],
    landingUrls: Array.isArray(raw.landingUrls) ? raw.landingUrls.map(clean).filter(Boolean) : [],
    citationCount: raw.citationCount ?? 0
  }
  const { title, year, authors, venue, doi, abstract } = paper
  return {
    id: randomUUID(), title, authors, year, venue, doi, abstract, paper,
    projects: [projectId], runs: [], addedAt, starred: false,
    origin: paper.source === 'local' ? 'local' : 'web', access: abstract ? 'Abstract only' : 'Missing'
  }
}

function addProject(b: Book, id: string): void {
  if (!b.projects.includes(id)) b.projects.push(id)
}

async function cited(run: RunSummary, sourceIds: Map<number, string>): Promise<Claim[]> {
  const out: Claim[] = []
  function record(text: unknown, references: number[], support?: unknown, heading?: string): void {
    const ids = Array.from(new Set(references.map(n => sourceIds.get(n)).filter((id): id is string => !!id)))
    if (!clean(text) || !ids.length) return
    const passages: Passage[] = []
    if (Array.isArray(support)) for (const ref of support) {
      const articleId = sourceIds.get(ref?.source)
      if (articleId && references.includes(ref.source) && clean(ref.quote) &&
        /^(?:Page [1-9]\d*|Article text|Abstract)$/.test(clean(ref.location))) {
        passages.push({ articleId, location: clean(ref.location), text: clean(ref.quote) })
      }
    }
    out.push({ runId: run.runId, text: clean(text), ids, ...(passages.length ? { passages } : {}), ...(clean(heading) ? {heading:clean(heading)} : {}) })
  }
  const sections = await array(join(run.runDir, 'claims.json'))
  for (const s of sections) {
    if (!Array.isArray(s?.paragraphs)) continue
    for (const p of s.paragraphs) if (Array.isArray(p?.sources)) record(p.text, p.sources, p.support, s.heading)
  }
  if (out.length || run.kind !== 'review') return out
  // Legacy reviews have reference numbers in Markdown. Never infer them from title order.
  const markdown = await fs.readFile(join(run.runDir, 'review.md'), 'utf8').catch(() => '')
  for (const line of markdown.split(/\r?\n/)) {
    if (/^## (References|Additional reading|Search record)\s*$/.test(line)) break
    if (/^(#|\*\*Scope)/.test(line)) continue
    const m = line.match(/^(.*?)((?: \[\d+\])+)\s*$/)
    if (!m) continue
    const text = m[1].replace(/\\([\\*_[\]\x60#|])/g, '$1')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    record(text, [...m[2].matchAll(/\[(\d+)\]/g)].map(r => Number(r[1])))
  }
  return out
}

/** Serialized metadata commits. PDF blobs are immutable and shared by content. */
export class ResearchStore {
  private pending: Promise<void> = Promise.resolve()
  private readonly index: string
  private readonly cache: ResearchCache
  constructor(private root: string) {
    this.index = join(root, 'workspace.json')
    this.cache = new ResearchCache(root, '')
  }

  private async load(): Promise<Catalogue> {
    try {
      const data: Catalogue = JSON.parse(await fs.readFile(this.index, 'utf8'))
      if (!data.projects?.length || !Array.isArray(data.articles) || !Array.isArray(data.indexed)) throw new Error('Invalid index')
      return data
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('Could not read your research index. The saved files are unchanged.')
      return { projects: [{ id: DEFAULT_PROJECT, name: 'My research', memory: '', createdAt: Date.now() }],
        articles: [], results: [], claims: [], indexed: [] }
    }
  }

  private commit<T>(fn: (db: Catalogue) => Promise<{ result: T; changed: boolean }>): Promise<T> {
    const next = this.pending.then(async () => {
      const db = await this.load()
      const { result, changed } = await fn(db)
      if (changed) await saveAtomic(this.index, db)
      return result
    })
    this.pending = next.then(() => {}, () => {})
    return next
  }

  private async available(book: Book): Promise<boolean> {
    if (!book.file || !book.digest || !/^[0-9a-f]{64}$/.test(book.digest) ||
        dirname(book.file) !== join(this.root, 'papers', book.digest.slice(0, 24)) ||
        !/\.(pdf|txt)$/i.test(book.file)) return false
    if (!(await this.safeDirectory(dirname(book.file)))) return false
    const st = await fs.lstat(book.file).catch(() => undefined)
    return !!st?.isFile() && st.size <= MAX_PDF
  }

  private async view(db: Catalogue): Promise<Workspace> {
    const articles = await Promise.all(db.articles.map(async book => {
      const { paper: _paper, digest: _digest, ...item } = book
      if (item.file && !(await this.available(book))) {
        item.file = undefined
        item.access = label(item)
        item.pages = item.total = undefined
        item.reason = 'The saved copy is missing. Retry or attach the article.'
      }
      return item
    }))
    return { projects: db.projects, articles, claims: db.claims, results: db.results.filter(r => ['matrix','chat','gaps'].includes(r.mode)) }
  }

  private async safeDirectory(dir: string): Promise<boolean> {
    const nodes = await Promise.all([dir, dirname(dir)].map(path => fs.lstat(path).catch(() => undefined)))
    return nodes.every(st => st?.isDirectory() && !st.isSymbolicLink())
  }

  private async store(book: Book, bytes: Buffer, plain: boolean, evidence: Pick<Evidence, 'pages' | 'total' | 'label'>): Promise<void> {
    const digest = hash(bytes)
    const dir = join(this.root, 'papers', digest.slice(0, 24))
    const name = pdfFileTitle(book.title).slice(0, Math.max(16, 250 - dir.length)).replace(/[\ud800-\udbff]$/, '').trimEnd()
    const file = join(dir, name + (plain ? '.txt' : '.pdf'))
    const parent = dirname(dir)
    await fs.mkdir(parent, { recursive: true })
    if ((await fs.lstat(parent)).isSymbolicLink()) throw new Error('Choose a library outside linked folders.')
    await fs.mkdir(dir, { recursive: true })
    if (!(await this.safeDirectory(dir))) throw new Error('Choose a library outside linked folders.')
    try { await fs.writeFile(file, bytes, { flag: 'wx' }) } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST' || !(await fs.lstat(file)).isFile() || hash(await fs.readFile(file)) !== digest) throw err
    }
    Object.assign(book, { file, digest, access: evidence.label, pages: evidence.pages, total: evidence.total, reason: undefined })
  }

  private async syncRun(db: Catalogue, run: RunSummary): Promise<boolean> {
    // An interrupted review may still add citations on resume. Index its final sources only once.
    if (!run?.runDir || !isAbsolute(run.runDir) || run.status === 'running' || run.resumable || db.indexed.includes(run.runId)) return false
    const sources = await array(join(run.runDir, 'sources.json'))
    const records = sources.length ? sources : (await array(join(run.runDir, 'evidence.json'))).map(e =>
      ({ paper: e?.paper ?? { title: e?.title, source: e?.origin === 'web' ? 's2' : 'local' }, evidence: e }))
    const excluded = await array(join(run.runDir, 'excluded.json'))
    if (!records.length && !excluded.length) return false
    const projectId = run.projectId ?? DEFAULT_PROJECT
    const ids = new Map<number, string>()
    for (const entry of [...records, ...excluded]) {
      const e: Evidence = entry?.evidence ?? {}
      if (!clean(entry?.paper?.title)) continue
      const incoming = makeBook(entry.paper, projectId, run.startedAt)
      let book = incoming.doi ? db.articles.find(b => b.doi && sameDoi(b.doi, incoming.doi!) && match(b, incoming.paper)) : undefined
      book ??= db.articles.find(b => match(b, incoming.paper))
      // Older versions could save a reading before the final report was ready.
      // Only reuse a short title without a shared DOI within the same run.
      if (!book && incoming.origin === 'web' && normalizeTitle(incoming.title).length <= 10) {
        book = db.articles.find(b => b.runs.some(r => r.id === run.runId) &&
          b.title === incoming.title && b.year === incoming.year &&
          (!b.doi || !incoming.doi || sameDoi(b.doi, incoming.doi)))
      }
      if (!book && e.file && typeof e.file === 'string' && /^papers\/[^\\/:*?"<>|\x00-\x1f]+\.(?:pdf|txt)$/i.test(e.file)) {
        // Match a renamed local copy by digest, without combining different DOIs.
        if (incoming.origin === 'local') {
          const file = join(run.runDir, e.file)
          const bytes = await this.runBytes(file).catch(() => undefined)
          if (bytes) {
            const digest = hash(bytes)
            book = db.articles.find(b => b.digest === digest && (!incoming.doi || !b.doi || sameDoi(incoming.doi, b.doi)))
          }
        }
      }
      if (!book) { book = incoming; db.articles.push(book) }
      addProject(book, projectId)
      book.addedAt = Math.max(book.addedAt, run.startedAt)
      if (!book.runs.some(r => r.id === run.runId)) book.runs.push({ id: run.runId, title: run.title, projectId, notes: clean(e.notes) || undefined })
      if (typeof entry.id === 'number' && Number.isInteger(entry.id)) ids.set(entry.id, book.id)
      if (incoming.origin === 'web' && (!book.doi || !book.abstract || book.origin === 'local')) {
        book.paper = { ...incoming.paper, doi: incoming.doi ?? book.doi, abstract: incoming.abstract || book.abstract }
        book.doi = book.paper.doi
        book.abstract = book.paper.abstract
        book.authors = incoming.authors.length ? incoming.authors : book.authors
        book.year ??= incoming.year
        book.venue = incoming.venue || book.venue
        book.origin = 'web'
      }
      if (book.file && book.access === 'Full text' && await this.available(book)) continue
      if (!book.file) {
        book.access = label(book)
        book.reason = clean(e.reason) || 'Full text was unavailable in this run.'
      }
      if (typeof e.file !== 'string' || !/^papers\/[^\\/:*?"<>|\x00-\x1f]+\.(?:pdf|txt)$/i.test(e.file)) continue
      const bytes = await this.runBytes(join(run.runDir, e.file)).catch(() => undefined)
      if (bytes) await this.store(book, bytes, /\.txt$/i.test(e.file), {
        ...e, label: e.label === 'Full text' ? 'Full text' : 'Partial text'
      })
      else if (!book.file) book.reason = 'The run copy is missing or unreadable.'
    }
    db.claims.push(...await cited(run, ids))
    db.indexed.push(run.runId)
    return true
  }

  private async runBytes(file: string): Promise<Buffer> {
    if ((await fs.lstat(dirname(file))).isSymbolicLink()) throw new Error('Linked folder')
    if (/\.pdf$/i.test(file)) return readLocalPdf(file, new AbortController().signal)
    const st = await fs.lstat(file)
    if (!st.isFile() || st.size > MAX_PDF) throw new Error('Invalid article')
    return fs.readFile(file)
  }

  sync(runs: RunSummary[]): Promise<Workspace> {
    return this.commit(async db => {
      let changed = false
      for (const r of runs) if (await this.syncRun(db, r)) changed = true
      const titles = new Map(runs.map(r => [r.runId, r.title]))
      for (const a of db.articles) for (const r of a.runs) {
        const title = titles.get(r.id)
        if (title && r.title !== title) { r.title = title; changed = true }
      }
      return { result: await this.view(db), changed }
    })
  }

  private async pdf(file: string, signal: AbortSignal): Promise<{ data: Buffer; text: PdfText; title: string }> {
    const data = await readLocalPdf(file, signal)
    const text = await this.cache.extract(data, signal)
    const title = text.title && !/^(?:untitled|Microsoft Word)/i.test(text.title) ? text.title : basename(file).slice(0, -4)
    return { data, text, title }
  }

  /** Stage immutable PDFs one at a time. Resolve IDs under the metadata lock so
   * a concurrent review or an overlapping folder can reuse the same copy. */
  private async linkFolders(projectId: string, paths: string[], signal: AbortSignal): Promise<Workspace> {
    const roots = reviewPaths({ pdfFolders: paths }).pdfFolders
    if (!roots?.length) throw new Error('Choose one or more PDF folders.')
    const initial = await this.load()
    if (!initial.projects.some(p => p.id === projectId)) throw new Error('Choose an existing project.')
    const books = new Map<string, Book>()
    const links: PaperFolder[] = []
    const visited = new Set<string>()
    for (const path of roots) {
      if (visited.has(folderKey(path))) continue
      visited.add(folderKey(path))
      if (folderKey(path) === folderKey(this.root)) throw new Error('Choose a folder outside the managed Library.')
      const folder: PaperFolder = { path, ids: [], skipped: 0, problems: [], scannedAt: Date.now() }
      const skip = (message: string) => {
        folder.skipped++
        if (folder.problems.length < 5) folder.problems.push(message.slice(0, 320))
      }
      const files = await scanPdfFolders([path], signal, this.root, { warn: skip, info() {} })
      const digests = new Set<string>()
      for (const file of files.sort()) {
        signal.throwIfAborted()
        try {
          const { data, text, title } = await this.pdf(file, signal)
          const digest = hash(data)
          if (!books.has(digest)) {
            const book = initial.articles.find(b => b.digest === digest) ?? makeBook({ source: 'local', title,
              authors: text.author ? [text.author] : [], doi: headerDoi(text), venue: '' }, projectId, Date.now())
            if (!await this.available(book)) await this.store(book, data, false, coverage(text))
            books.set(digest, book)
          }
          digests.add(digest)
        } catch (e) {
          signal.throwIfAborted()
          if (['ENOSPC','EROFS'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e
          skip(basename(file) + ' — ' + (e as Error).message)
        }
      }
      folder.ids = [...digests]
      links.push(folder)
    }
    return this.commit(async db => {
      signal.throwIfAborted()
      const project = db.projects.find(p => p.id === projectId)
      if (!project) throw new Error('Choose an existing project.')
      const byDigest = new Map(db.articles.filter(b=>b.digest).map(b => [b.digest!, b]))
      for (const [digest, book] of books) {
        const existing = byDigest.get(digest)
        if (existing) {
          if (existing.file !== book.file && !await this.available(existing))
            Object.assign(existing, { file:book.file, access:book.access, pages:book.pages, total:book.total, reason:undefined })
          addProject(existing, projectId)
        } else {
          if (db.articles.some(b => b.id === book.id)) throw new Error('A paper changed while scanning. Rescan the folder.')
          addProject(book, projectId)
          db.articles.push(book)
          byDigest.set(digest,book)
        }
      }
      for (const folder of links) folder.ids = folder.ids.map(digest => byDigest.get(digest)!.id)
      project.paperFolders = [...links, ...(project.paperFolders ?? []).filter(f => !visited.has(folderKey(f.path)))]
      const result = await this.view(db)
      signal.throwIfAborted()
      return { result, changed: true }
    })
  }

  async update(a: ResearchAction, signal: AbortSignal): Promise<Workspace> {
    if (a.type === 'linkFolders') return this.linkFolders(a.projectId, a.paths, signal)
    // Slow file/network operations stay outside the metadata lock.
    const imports: { data: Buffer; text: PdfText; title: string }[] = []
    if (a.type === 'import' || a.type === 'attach') {
      const files = a.type === 'attach' ? [a.file] : a.files
      if (!Array.isArray(files) || !files.length || files.length > 40) throw new Error('Choose 1–40 PDFs.')
      for (const file of files) {
        if (typeof file !== 'string' || !isAbsolute(file)) throw new Error('Choose a local PDF.')
        imports.push(await this.pdf(file, signal))
      }
    }
    const recovered = a.type === 'retry' ? await this.recover(a.id, signal) : undefined
    signal.throwIfAborted()
    return this.commit(async db => {
      if ('projectId' in a && !db.projects.some(p => p.id === a.projectId)) throw new Error('Choose an existing project.')
      const get = (id: string): Book => {
        const b = db.articles.find(b => b.id === id)
        if (!b) throw new Error('This paper could not be found. Refresh the library.')
        return b
      }
      switch (a.type) {
        case 'project': {
          const name = clean(a.name)
          if (!name || name.length > 80) throw new Error('Enter a project name of up to 80 characters.')
          if (db.projects.some(p => p.id !== a.id && p.name.toLowerCase() === name.toLowerCase())) throw new Error('A project already has that name.')
          const memory = clean(a.memory)
          if (a.id) {
            const p = db.projects.find(p => p.id === a.id)
            if (!p) throw new Error('Project unavailable.')
            Object.assign(p, { name, memory })
          } else db.projects.push({ id: randomUUID(), name, memory, createdAt: Date.now() })
          break
        }
        case 'unlinkFolder': {
          const project = db.projects.find(p => p.id === a.projectId)!
          project.paperFolders = project.paperFolders?.filter(f => f.path !== a.path)
          break
        }
        case 'analysisTitle': {
          const item = db.results.find(r=>r.id===a.id && r.projectId===a.projectId)
          if (!item) throw new Error('Select an analysis in this project.')
          const title = clean(a.value)
          if (!title || title.length>220) throw new Error('Enter a title of 1 to 220 characters.')
          item.displayTitle = title
          break
        }
        case 'displayTitle': {
          const book = get(a.id)
          const title = clean(a.value)
          if (!title || title.length > 500) throw new Error('Enter a library title of 1 to 500 characters.')
          if (title === book.title) delete book.displayTitle
          else book.displayTitle = title
          break
        }
        case 'star': get(a.id).starred = !!a.value; break
        case 'share': {
          for (const id of a.ids) addProject(get(id), a.projectId)
          break
        }
        case 'import':
        case 'attach':
          for (const { data, text, title } of imports) {
            const digest = hash(data)
            const previous = db.articles.find(b => b.digest === digest)
            if (previous && a.type === 'attach' && previous.id !== a.id) throw new Error('This PDF is already attached to another paper.')
            const b = a.type === 'attach' ? get(a.id) : previous ?? makeBook({ source: 'local', title,
              authors: text.author ? [text.author] : [], doi: headerDoi(text), venue: '' }, a.projectId, Date.now())
            if (a.type === 'attach' && !matchesDownloadedPaper(b.paper, text))
              throw new Error('The PDF appears to be a different paper. Check its title and identifier before attaching it.')
            if (a.type === 'import') {
              addProject(b, a.projectId)
              if (!previous) db.articles.push(b)
            }
            await this.store(b, data, false, coverage(text))
          }
          break
        case 'retry': {
          if (!recovered) throw new Error('Could not download this paper.')
          const b = get(a.id)
          if (b.access === 'Partial text' && recovered.text.clipped) throw new Error('Only another partial copy was available.')
          await this.store(b, recovered.data, recovered.plain, coverage(recovered.text))
          break
        }
        default: throw new Error('Unknown research action.')
      }
      return { result: await this.view(db), changed: true }
    })
  }

  private async recover(id: string, signal: AbortSignal) {
    const book = (await this.load()).articles.find(b => b.id === id)
    if (!book || book.origin !== 'web') throw new Error('Choose a web source or attach the PDF yourself.')
    const dir = await fs.mkdtemp(join(tmpdir(), 'po-copy-'))
    try {
      const [paper] = await resolveCopies([book.paper], signal, silent)
      const { document: doc, attempts } = await retrieve(paper, { runDir: dir, signal })
      if (!doc) throw new Error(attempts.join(' / ') + '. Attach a PDF if you have a copy.')
      return { data: await fs.readFile(join(dir, doc.file)), text: doc.text, plain: doc.file.endsWith('.txt') }
    } finally { await fs.rm(dir, { recursive: true, force: true }).catch(() => {}) }
  }

  saveResult(result: ResearchResult): Promise<void> {
    return this.commit(async db => {
      if (!db.projects.some(p => p.id === result.projectId)) throw new Error('Project unavailable.')
      db.results.unshift(result)
      return { result: undefined, changed: true }
    })
  }

  async cacheFor(projectId: string, model: string, allProjects = false): Promise<ResearchCache> {
    const db = await this.load()
    if (!db.projects.some(p => p.id === projectId)) throw new Error('Choose a project.')
    const sources = []
    for (const b of db.articles) {
      if ((allProjects || b.projects.includes(projectId)) && b.digest && b.file && await this.available(b))
        sources.push({ paper: b.paper, file: b.file, digest: b.digest, partial: b.access !== 'Full text' })
    }
    return new ResearchCache(this.root, model, sources)
  }

  async pages(id: string): Promise<Passage[]> {
    const book = (await this.load()).articles.find(b => b.id === id)
    if (!book) throw new Error('Paper unavailable.')
    const fallback = book.abstract ? [{ articleId: id, location: 'Abstract', text: book.abstract }] : []
    if (!book.file || !(await this.available(book))) return fallback
    const data = await fs.readFile(book.file)
    if (hash(data) !== book.digest) throw new Error('This paper has changed on disk. Import it again to use the updated text.')
    if (book.file.endsWith('.txt')) return [{ articleId: id, location: 'Article text', text: data.toString('utf8').slice(0, 220000) }]
    const t = await this.cache.extract(data, new AbortController().signal)
    return t.pages.map((text, i) => ({ articleId: id, location: 'Page ' + (i + 1), text })).filter(p => p.text.trim())
  }

  async getPaper(id: string): Promise<ScholarPaper> {
    const book = (await this.load()).articles.find(b => b.id === id)
    if (!book) throw new Error('Paper unavailable.')
    return book.paper
  }

  async readPdf(projectId: string, id: string): Promise<Uint8Array> {
    const book = (await this.load()).articles.find(b => b.id === id && b.projects.includes(projectId))
    if (!book?.file || !/\.pdf$/i.test(book.file) || !await this.available(book)) throw new Error('No PDF is available for this paper.')
    const data = await readLocalPdf(book.file, new AbortController().signal)
    if (hash(data) !== book.digest) throw new Error('This paper has changed on disk. Import it again.')
    return new Uint8Array(data)
  }

  async addRecords(projectId: string, papers: ScholarPaper[]): Promise<Article[]> {
    if (!Array.isArray(papers) || papers.length > 5000 || papers.some(p => !clean(p?.title))) throw new Error('Choose up to 5,000 titled papers.')
    return this.commit(async db => {
      if (!db.projects.some(p => p.id === projectId)) throw new Error('Choose an existing project.')
      const ids = papers.map(p => {
        const incoming = makeBook(p, projectId, Date.now())
        const book = db.articles.find(b => match(b, incoming.paper))
        if (!book) {
          db.articles.push(incoming)
          return incoming.id
        }
        addProject(book, projectId)
        if (!book.doi && incoming.doi) book.paper.doi = book.doi = incoming.doi
        if (!book.abstract && incoming.abstract) book.paper.abstract = book.abstract = incoming.abstract
        if (!book.authors.length && incoming.authors.length) book.paper.authors = book.authors = incoming.authors
        if (!book.year && incoming.year) book.paper.year = book.year = incoming.year
        if (!book.venue && incoming.venue) book.paper.venue = book.venue = incoming.venue
        if (p.source !== 'local') {
          book.origin = 'web'
          book.paper = { ...book.paper, ...incoming.paper, doi: book.doi, title: book.title, authors: book.authors, year: book.year,
            abstract: book.abstract, venue: book.venue, pdfUrls: Array.from(new Set([...(book.paper.pdfUrls ?? []), ...(incoming.paper.pdfUrls ?? [])])) }
        }
        if (!book.file) book.access = label(book)
        return book.id
      })
      const index = new Map((await this.view(db)).articles.map(a => [a.id, a]))
      return { result: ids.map(id => index.get(id)!), changed: ids.length > 0 }
    })
  }
}

function coverage(t: PdfText): Pick<Evidence, 'pages' | 'total' | 'label'> {
  const pages = t.pages.filter(p => p.trim()).length
  return { pages, total: t.total, label: t.clipped || pages !== t.total ? 'Partial text' : 'Full text' }
}
