import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import { extractPdf, readLocalPdf, type PdfText } from './pdf'
import type { ScholarPaper } from './scholar'
import type { Document, Evidence } from './evidence'

export function hash(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex')
}

export async function saveAtomic(file: string, value: unknown): Promise<void> {
  await fs.mkdir(dirname(file), { recursive: true })
  const tmp = file + '.' + randomUUID() + '.tmp'
  await fs.writeFile(tmp, JSON.stringify(value), { flag: 'wx' })
  try { await fs.rename(tmp, file) } finally { await fs.unlink(tmp).catch(() => {}) }
}

export interface CachedSource {
  digest: string
  partial?: boolean
  paper: ScholarPaper
  file: string
}

/** Keep the PDF extraction cache independent of model-specific reading notes. */
export class ResearchCache {
  constructor(private root: string, private model: string, private sources: CachedSource[] = []) {}

  async extract(data: Buffer, signal: AbortSignal): Promise<PdfText> {
    signal.throwIfAborted()
    const file = join(this.root, 'text', hash(data) + '.json')
    try {
      const t: PdfText = JSON.parse(await fs.readFile(file, 'utf8'))
      if (Array.isArray(t.pages) && t.pages.every(p => typeof p === 'string') && t.total >= t.pages.length) return t
    } catch { /* First read or incomplete cache. */ }
    const text = await extractPdf(data, signal)
    await saveAtomic(file, text)
    return text
  }

  libraryPdfs(): CachedSource[] {
    return this.sources.filter(s => /\.pdf$/i.test(s.file))
  }

  attached(file: string, digest: string): ScholarPaper | undefined {
    return this.sources.find(s => s.digest === digest && s.file === file)?.paper
  }

  async existing(p: ScholarPaper, signal: AbortSignal): Promise<{ data: Buffer; text: PdfText } | undefined> {
    const doi = p.doi?.toLowerCase().trim()
    const found = doi && this.sources.find(s => !s.partial && s.paper.doi?.toLowerCase().trim() === doi && /\.pdf$/i.test(s.file))
    if (!found) return
    try {
      const data = await readLocalPdf(found.file, signal)
      if (hash(data) === found.digest) return { data, text: await this.extract(data, signal) }
    } catch { signal.throwIfAborted() }
    return
  }

  private key(doc: Document, question: string): string {
    const fingerprint = JSON.stringify(['evidence-v1', this.model, question, doc.paper.title,
      doc.file.endsWith('.txt'), doc.text.total, doc.text.clipped, doc.text.pages])
    return join(this.root, 'analysis', hash(fingerprint) + '.json')
  }

  async notes(doc: Document, question: string, analyze: () => Promise<Evidence>): Promise<{ evidence: Evidence; reused: boolean }> {
    const file = this.key(doc, question)
    try {
      const item: Evidence = JSON.parse(await fs.readFile(file, 'utf8'))
      if (item.notes?.trim() && (item.label === 'Full text' || item.label === 'Partial text')) {
        return { evidence: { ...item, file: doc.file }, reused: true }
      }
    } catch { /* A new question, document, model or cache version requires fresh analysis. */ }
    const evidence = await analyze()
    if (evidence.notes?.trim()) await saveAtomic(file, { ...evidence, file: undefined })
    return { evidence, reused: false }
  }
}
