import { promises as fs } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import type { ReviewOptions, ReviewSources } from '../shared/ipc'
import { savePdf, localPaper, type Document, type EvidenceContext } from './evidence'
import { readLocalPdf, extractPdf } from './pdf'
import { hash } from './research-cache'
import { sameWork } from './scholar'
import { throwIfCancelled } from './types'

export function reviewPaths(input: ReviewSources): ReviewSources {
  const { pdfFolders = [], libraryScope, localOnly } = input
  if (!Array.isArray(pdfFolders) || pdfFolders.some(p =>
    typeof p !== 'string' || !isAbsolute(p) || p.includes('\0')))
    throw new Error('Use a full path for each PDF folder.')
  if (libraryScope !== undefined && libraryScope !== 'project' && libraryScope !== 'all')
    throw new Error('Choose which Library PDFs to include.')
  if (localOnly !== undefined && typeof localOnly !== 'boolean') throw new Error('Check the local PDF settings.')
  if (localOnly && !pdfFolders.length && !libraryScope && !input.localPdfs?.length)
    throw new Error('Add PDFs, choose folders or enable the Library for a local review.')
  return { pdfFolders: pdfFolders.length ? [...new Set(pdfFolders.map(p => resolve(p)))] : undefined,
    libraryScope, localOnly: localOnly || undefined }
}

export const folderKey = (path: string): string => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path)

const key = folderKey

async function regularPath(path: string): Promise<void> {
  const absolute = resolve(path)
  if (relative(absolute, await fs.realpath(absolute)) === '') return
  // Windows expands short names such as RUNNER~1 when resolving a real path.
  // Check the actual path entries for links before rejecting an alias.
  for (let current = absolute; ; current = dirname(current)) {
    if ((await fs.lstat(current)).isSymbolicLink()) throw new Error('Choose a path without symbolic links.')
    if (dirname(current) === current) break
  }
}

async function candidates(options: ReviewOptions, ctx: EvidenceContext): Promise<Map<string, string>> {
  const files = new Map<string, string>()
  const add = (file: string): void => { files.set(key(file), file) }
  options.localPdfs?.forEach(add)
  if (options.libraryScope) ctx.cache?.libraryPdfs().forEach(s => add(s.file))
  for (const file of await scanPdfFolders(options.pdfFolders ?? [], ctx.signal, ctx.runDir, ctx.log)) add(file)
  return files
}

/** Both review runs and linked project folders skip nested symlinks and managed output. */
export async function scanPdfFolders(paths: string[], signal: AbortSignal, exclude: string,
  log: Pick<EvidenceContext['log'], 'warn' | 'info' | 'checkpoint'>): Promise<string[]> {
  const files: string[] = []
  const roots = new Set(paths.map(key))
  const pending = [...paths]
  const visited = new Set<string>()
  while (pending.length) {
    throwIfCancelled(signal)
    await log.checkpoint?.()
    const dir = pending.pop()!
    if (visited.has(key(dir)) || key(dir) === key(exclude)) continue
    visited.add(key(dir))
    try {
      await regularPath(dir)
      if (!(await fs.lstat(dir)).isDirectory()) throw new Error('Choose a directory.')
      for (const item of await fs.readdir(dir, { withFileTypes: true })) {
        if (item.isDirectory()) pending.push(join(dir, item.name))
        else if (item.isFile() && /\.pdf$/i.test(item.name)) files.push(join(dir, item.name))
      }
    } catch (e) {
      const message = 'Cannot scan PDF folder ' + dir + '. ' + (e as Error).message
      if (roots.has(key(dir))) throw new Error(message)
      log.warn(message)
    }
    if (visited.size % 100 === 0) log.info('Scanned ' + visited.size + ' folders for PDFs.')
  }
  return files
}

const common = new Set(('the and for are what how when who why where with from which this that these those have has does can ' +
  'about into between their there more most than also please write review systematic literature research studies study paper papers ' +
  'compare analysis evidence findings based using use results impact effects effect include show provide recent').split(' '))

function terms(text: string): Set<string> {
  return new Set((text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(t => t.length >= 2 && !common.has(t) && !/^\d+$/.test(t))
    .map(t => t.length > 4 ? t.replace(/s$/, '') : t))
}

function relevance(query: Set<string>, title: string, summary: string, body: string): number {
  const matches = new Map<string, number>()
  for (const [part, weight] of [[title, 8], [summary, 4], [body, 1]] as const) {
    for (const term of terms(part)) if (query.has(term) && !matches.has(term)) matches.set(term, weight)
  }
  const score = [...matches.values()].reduce((a, b) => a + b, 0)
  return matches.size >= Math.min(query.size, 2) || score >= 8 ? score : 0
}

type Candidate = Document & { digest: string; score: number; pinned: boolean; hasTitle: boolean }

export async function reviewPdfs(options: ReviewOptions, ctx: EvidenceContext): Promise<Document[]> {
  const { signal, log, cache } = ctx
  const files = await candidates(options, ctx)
  if (!files.size && !options.localOnly) {
    if (options.pdfFolders?.length || options.libraryScope) log.warn('No local PDFs found. Continuing with web searches.')
    return []
  }
  const explicit = new Set(options.localPdfs?.map(key))
  const known = cache?.libraryPdfs() ?? []
  const byFile = new Map(known.map(s => [key(s.file), s]))
  const byDigest = new Map(known.map(s => [s.digest, s.paper]))
  const seen = new Set<string>()
  const query = terms(ctx.question)
  const chosen: Candidate[] = []
  const budget = options.maxSources
  let checked = 0
  let skipped = 0
  // Keep only the best texts in memory. No candidate reaches the provider during screening.
  for (const [id, file] of files) {
    throwIfCancelled(signal)
    await log.checkpoint?.()
    if (++checked === 1 || checked % 10 === 0 || checked === files.size)
      log.stage('setup', 'running', 'Screening local PDFs ' + checked + '/' + files.size)
    const manual = explicit.has(id)
    try {
      await regularPath(file)
      const data = await readLocalPdf(file, signal)
      const digest = hash(data)
      const saved = byFile.get(id)
      if (saved && saved.digest !== digest) throw new Error('Library PDF changed. Import it again.')
      if (seen.has(digest)) continue
      seen.add(digest)
      const text = cache ? await cache.extract(data, signal) : await extractPdf(data, signal)
      const metadata = saved?.paper ?? byDigest.get(digest)
      const paper = localPaper(file, text, metadata)
      const pinned = manual && explicit.size <= budget
      const score = pinned ? Infinity : relevance(query, paper.title, [paper.doi, ...paper.authors, paper.abstract,
        text.pages[0]?.slice(0, 3500)].join(' '), text.pages.join(' '))
      if (!score) continue
      // Different folders often contain unrelated downloads called article.pdf.
      const hasTitle = !!metadata || (!!text.title && text.title === paper.title)
      const duplicate = hasTitle ? chosen.findIndex(c => c.hasTitle && sameWork(c.paper, paper)) : -1
      if (duplicate >= 0) {
        if (chosen[duplicate].score >= score) continue
        chosen.splice(duplicate, 1)
      }
      chosen.push({ paper, text, file, digest, score, pinned, hasTitle })
      chosen.sort((a, b) => b.score - a.score)
      if (chosen.length > budget) chosen.pop()
    } catch (e) {
      throwIfCancelled(signal)
      const message = 'Could not read ' + basename(file) + '. ' + (e as Error).message
      if (manual && explicit.size <= budget) throw new Error(message)
      if (++skipped <= 5) log.warn(message)
    }
  }
  if (skipped) log.warn('Skipped ' + skipped + ' unreadable PDFs.')
  const pinned = chosen.filter(c => c.pinned).length
  const selected = options.localOnly || explicit.size >= budget ? chosen : chosen.slice(0, pinned + Math.ceil((budget - pinned) / 2))
  if (files.size || options.pdfFolders?.length || options.libraryScope)
    log.info('Selected ' + selected.length + ' of ' + files.size + ' local PDFs.')
  if (options.localOnly && !selected.length)
    throw new Error('No readable, matching PDFs. Check the folders or Library, change the prompt, or attach specific papers.')
  const docs: Document[] = []
  for (const { file, digest, text, paper } of selected) {
    throwIfCancelled(signal)
    await log.checkpoint?.()
    await regularPath(file)
    const data = await readLocalPdf(file, signal)
    if (hash(data) !== digest) throw new Error('PDF changed during review. Retry with ' + basename(file))
    docs.push({ text, paper, file: await savePdf(ctx.runDir, data, paper.title) })
  }
  return docs
}
