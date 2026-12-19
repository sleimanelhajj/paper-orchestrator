import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { readContext, draftMaterials } from '../src/engine/context'
import { checkPdf, extractPdf, pdfUrl, publicAddress } from '../src/engine/pdf'
import { runReview } from '../src/engine/agents/review'
import { runLiteratureAgent } from '../src/engine/agents/literature'
import { buildRunPaths } from '../src/engine/pipeline'
import { checkSources, importPdfs, listLibrary, pageGroups, pdfFileTitle, savePdf, studyPapers, type EvidenceContext } from '../src/engine/evidence'
import { configureScholarTiming, searchPapers, type ScholarPaper } from '../src/engine/scholar'
import type { LLMRequest } from '../src/engine/types'
import { helpRequest } from '../src/shared/help'

// Tiny fixture with a real cross-reference table. Final-page text is absent from the abstract.
function pdf(): Buffer {
  const content = (text: string): string => {
    const body = 'BT /F 10 Tf 24 720 Td (' + text + ') Tj ET'
    return '<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream'
  }
  const page = (n: number): string => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F 7 0 R >> >> /Contents ' + n + ' 0 R >>'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>', page(5), page(6),
    content('The experiment compares two approaches for arranging a public library catalogue. All books have an index.'),
    content('The final page includes the late-page marker and the control measurements for each group.'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Title (Libraries and Books) /Author (A Researcher) >>'
  ]
  let data = '%PDF-1.4\n'
  const offsets = objects.map((obj, i) => {
    const offset = data.length
    data += i + 1 + ' 0 obj\n' + obj + '\nendobj\n'
    return String(offset).padStart(10, '0') + ' 00000 n \n'
  })
  const start = data.length
  data += 'xref\n0 9\n0000000000 65535 f \n' + offsets.join('') +
    'trailer\n<< /Size 9 /Root 1 0 R /Info 8 0 R >>\nstartxref\n' + start + '\n%%EOF\n'
  return Buffer.from(data)
}

let dir: string
let folder: string
let ctx: EvidenceContext
let calls: LLMRequest[]
const web: ScholarPaper = { title: 'Readable Paper', source: 'openalex', authors: ['Ada'], year: 2021, citationCount: 2,
  venue: 'Journal', abstract: 'Short summary', openAccess: true, pdfUrls: ['https://example.org/paper.pdf'] }
beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), 'po-v5-'))
  folder = join(dir, 'notes')
  await fs.mkdir(folder)
  calls = []
  ctx = {
    runDir: dir, stage: 'writing', question: 'Which studies?', signal: new AbortController().signal,
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), stage: vi.fn() },
    download: vi.fn(async () => pdf()),
    llm: {
      complete: async req => {
        calls.push(req)
        if (req.label?.startsWith('Read PDF')) return 'Page 2 contains measurements.'
        return '\\documentclass{article}\\begin{document}Discuss \\cite{AttachedPDF1}.\\end{document}'
      },
      completeJSON: async <T>(req: LLMRequest) => {
        calls.push(req)
        if (req.label === 'Prepare research notes') return { idea: 'Test idea', experimentalLog: 'Results missing.' } as T
        if (req.label === 'literature: plan queries') return { queries: ['libraries'] } as T
        if (req.label === 'literature: filter results') return { selected: [1, 2] } as T
        return { sections: [{ heading: 'Findings', paragraphs: [{ text: 'A small study.', sources: [1] }] }] } as T
      }
    }
  }
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await fs.rm(dir, { recursive: true, force: true })
})

describe('PDF acquisition and evidence', () => {
  it('keeps human titles, Unicode and accents, while handling invalid characters, device names and collisions', async () => {
    expect(pdfFileTitle('L’école / 東京: état?')).toBe('L’école 東京 état')
    expect(pdfFileTitle('CON')).toBe('_CON')
    expect(pdfFileTitle('Title.pdf')).toBe('Title')
    const title = 'Unabridged article title longer than forty-six characters with a final word'
    const files = await Promise.all([savePdf(dir, pdf(), title), savePdf(dir, pdf(), title)])
    expect(files.sort()).toEqual(['papers/' + title + ' (2).pdf', 'papers/' + title + '.pdf'])
    const long = await savePdf(dir, pdf(), 'A'.repeat(500))
    expect(join(dir, long).length).toBeLessThan(260)
    expect(await fs.readFile(join(dir, files[0]))).toEqual(pdf())
  })

  it('rejects private destinations, credentials, non-HTTPS, untrusted ports and login pages', () => {
    for (const url of ['file:///x.pdf', 'http://example.org/x', 'https://127.1/y', 'https://user@example.org', 'https://host.example:8443', 'https://localhost/x'])
      expect(() => pdfUrl(url)).toThrow()
    for (const ip of ['127.0.0.1', '169.254.169.254', '192.168.1.1', '::1', '::ffff:10.0.0.1', 'fe80::1'])
      expect(publicAddress(ip)).toBe(false)
    expect(publicAddress('8.8.8.8')).toBe(true)
    expect(() => checkPdf(Buffer.from('<html>sign in'))).toThrow()
    expect(() => checkSources({ localPdfs: ['a.txt'] })).toThrow()
  })

  it('extracts pages and metadata and keeps all page groups in order', async () => {
    const doc = await extractPdf(pdf(), ctx.signal)
    expect(doc.title).toBe('Libraries and Books')
    expect(doc.pages).toHaveLength(2)
    expect(doc.pages[1]).toContain('late-page marker')
    const chunks = pageGroups(['a'.repeat(90000), 'b'.repeat(19000), 'last'])
    expect(chunks.length).toBeGreaterThan(2)
    expect(chunks.flat().at(-1)).toBe('[p. 3] last')
  })

  it('passes final-page evidence to synthesis, links local PDFs and supports missing abstracts', async () => {
    await fs.writeFile(join(folder, 'notes.md'), 'Focus on library size')
    const closed = { ...web, title: 'Closed', openAccess: false, pdfUrls: [] }
    await runReview({ topic: 'Which studies?', contextDir: folder, maxSources: 10, researchCutoff: '2025-02',
      downloadPdfs: true, openAccessOnly: true }, { ...ctx, search: async () => ({
      papers: [closed, { ...web, abstract: '' }]
    }) })
    expect(calls.find(c => c.label?.startsWith('Read PDF'))?.prompt).toContain('late-page marker')
    expect(calls.find(c => c.label === 'Synthesize the literature')?.prompt).toContain('Page 2 contains measurements.')
    expect(calls[0].prompt).toContain('Focus on library size')
    const report = await fs.readFile(join(dir, 'review.html'), 'utf8')
    expect(report).toContain('Full text')
    expect(report).toContain('papers/Readable%20Paper.pdf')
    expect(report).not.toContain('Closed')
    expect(report).not.toContain('Focus on library size')
    expect(await fs.readFile(join(dir, 'search.json'), 'utf8')).not.toContain(dir)
    const library = await listLibrary([{ runId: 'r', runDir: dir, title: 'Test', status: 'done', startedAt: 1 }])
    expect(library).toMatchObject([{ title: web.title, file: join(dir, 'papers/Readable Paper.pdf'), origin: 'web' }])
  })

  it('marks partial text honestly and never fabricates missing source material', async () => {
    const studies = await studyPapers([{ paper: web, file: 'papers/Sample.pdf', text: { pages: ['Page one', ''], clipped: false, total: 2, title: '', author: '' } }], [], false, ctx)
    expect(studies[0].evidence.label).toBe('Partial text')
    const failed = await studyPapers([], [web, { ...web, abstract: '' }], true, { ...ctx, download: async () => Buffer.from('login') })
    expect(failed).toHaveLength(1)
    expect(failed[0].evidence).toMatchObject({ label: 'Abstract only' })
    await studyPapers([], [web], false, ctx)
    expect(ctx.download).not.toHaveBeenCalled()
  })

  it('uses attached papers even with unavailable web search and leaves originals unchanged', async () => {
    const file = join(folder, 'download.pdf')
    await fs.writeFile(file, pdf())
    await runReview({ topic: 'Example', localPdfs: [file], researchCutoff: '2025-01', maxSources: 10 },
      { ...ctx, search: async () => ({ papers: [], error: 'offline' }) })
    expect(await fs.readFile(join(dir, 'review.md'), 'utf8')).toContain('Libraries%20and%20Books.pdf')
    expect(await fs.readFile(join(dir, 'references.bib'), 'utf8')).toContain('@misc{AttachedPDF1')
    expect(await fs.readFile(file)).toEqual(pdf())
    expect(ctx.download).not.toHaveBeenCalled()
  })

  it('carries full-text notes into the full-paper writing stages', async () => {
    const file = join(folder, 'supplied.pdf')
    await fs.writeFile(file, pdf())
    const paths = buildRunPaths(dir, 'idea.md', 'experimental_log.md')
    await fs.writeFile(paths.outlineFile, '{}')
    await runLiteratureAgent({ ...ctx, paths, settings: { sources: { localPdfs: [file] }, provider: 'claude',
      researchCutoff: '2025-06', concurrency: 1, plottingCriticRounds: 0, maxReflections: 1, usePlotting: false, toolchain: { latex: null, python: null } } })
    const map = JSON.parse(await fs.readFile(paths.citationMapFile, 'utf8'))
    expect(map.AttachedPDF1).toMatchObject({ access: 'Full text', pdfEvidence: 'Page 2 contains measurements.' })
    expect(calls.at(-1)?.prompt).toContain('Page 2 contains measurements.')
  })

  it('cancels before parsing a document', async () => {
    await expect(importPdfs(['missing.pdf'], { ...ctx, signal: AbortSignal.abort() })).rejects.toThrow(/cancel/i)
  })
})

describe('folder context and guidance', () => {
  it('reads useful notes, CSV and DOCX while skipping hidden, sensitive and previous run content', async () => {
    await fs.mkdir(join(folder, 'results'))
    await fs.mkdir(join(folder, 'old'))
    await fs.writeFile(join(folder, 'old/run.log'), 'old')
    await fs.writeFile(join(folder, 'old/report.md'), 'private')
    await fs.writeFile(join(folder, '.hidden.md'), 'private')
    await fs.writeFile(join(folder, 'credentials.json'), 'private')
    await fs.writeFile(join(folder, 'log.txt'), 'password=private')
    await fs.writeFile(join(folder, 'results/data.csv'), 'amount,year\n6,2022')
    await fs.writeFile(join(folder, 'study.docx'), zipSync({ 'word/document.xml': strToU8('<w:p><w:t>Word notes</w:t></w:p>') }))
    const records = await readContext(folder, ctx)
    expect(records).toHaveLength(2)
    expect(JSON.stringify(records)).toContain('Word notes')
    expect(JSON.stringify(records)).not.toContain('private')
  })

  it('creates both drafts inside the run only and preserves existing notes', async () => {
    await fs.writeFile(join(folder, 'idea.md'), 'Original research question')
    await fs.writeFile(join(folder, 'test.csv'), 'year,count\n2020,5')
    await draftMaterials(folder, 'Topic', ctx)
    expect(await fs.readFile(join(dir, 'raw_materials/test.csv'), 'utf8')).toContain('2020,5')
    expect(calls[0].prompt).toContain('Original research question')
    expect(calls[0].system).toContain('Never invent')
    expect(await fs.readFile(join(folder, 'idea.md'), 'utf8')).toBe('Original research question')
    expect(await fs.readFile(join(dir, 'raw_materials/idea.md'), 'utf8')).toContain('Test idea')
    expect(await fs.readFile(join(dir, 'raw_materials/experimental_log.md'), 'utf8')).toContain('Results missing')
    await expect(draftMaterials(folder, 'Again', ctx)).rejects.toThrow(/EEXIST/)
  })

  it('does not invent notes when no files are readable', async () => {
    await expect(draftMaterials(folder, 'Topic', ctx)).rejects.toThrow('No readable context')
    expect(calls).toHaveLength(0)
  })

  it('limits screen help to the last three exchanges and the screen name', () => {
    const history = Array.from({ length: 5 }, (_, i) => ({ question: 'q' + i, answer: 'a' + i }))
    const request = helpRequest('Next?', 'Library', history)
    expect(JSON.parse(request.prompt)).toEqual({ screen: 'Library', question: 'Next?', recent: history.slice(2) })
    expect(request.system).toContain('Download and analyze open PDFs')
  })

  it('filters open metadata before fallback and sends no Scholar API key to OpenAlex', async () => {
    configureScholarTiming({ retryBaseMs: 1, s2IntervalMs: 1, s2KeyedIntervalMs: 1, openAlexIntervalMs: 1 })
    const fetcher = vi.fn(async (url: string, opts: RequestInit) => {
      if (url.includes('semanticscholar')) {
        expect(url).toContain('openAccessPdf')
        return Response.json({ data: [{ title: 'Closed', isOpenAccess: false }] })
      }
      expect(url).toContain('filter=is_oa:true')
      expect(opts.headers).toEqual({})
      return Response.json({ results: [
        { title: 'Closed', open_access: { is_oa: false } },
        { title: 'Open', open_access: { is_oa: true }, locations: [{ is_oa: true, pdf_url: 'https://example.org/open.pdf' }, { is_oa: false, pdf_url: 'https://example.org/closed.pdf' }] }
      ] })
    })
    vi.stubGlobal('fetch', fetcher)
    const result = await searchPapers('book', { openAccessOnly: true, apiKey: 'x' })
    expect(result.papers).toMatchObject([{ title: 'Open', pdfUrls: ['https://example.org/open.pdf'] }])
    expect(result.papers).toHaveLength(1)
  })
})
