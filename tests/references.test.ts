import { describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { bibliography, parseReferences } from '../src/engine/references'
import { labelReferences, mergeReferences, ReferenceStore } from '../src/engine/references-store'
import { renderDocument } from '../src/engine/export-documents'
import { noteTable, matrixTable, reviewTable, referenceTable } from '../src/engine/export-content'
import { ResearchStore } from '../src/engine/workspace'
import type { Article } from '../src/shared/research'
import type { StudioNote } from '../src/shared/studio'

const bib = '@article{doe2022,\n title={{A {nested} title \\& testing}},\n' +
  'author="Doe, Jane and Ng, Ana", year=2022,\n journal={Sample Journal}, volume={15}, number={3},' +
  'pages={23--37}, keywords={Imaging, Biology}, doi={10.1000/Hello}, ' +
  'abstract={First line,\nsecond line.}, file={C:/private/path.pdf}}\n' +
  '@book{b1,title={Handbook},author={Example, A.},publisher={Press},year={2021},isbn={998}}'
const ris = '\uFEFFTY  - JOUR\r\nTI  - A nested title & testing\r\nAU  - Doe, Jane\r\nAU  - Ng, Ana\r\n' +
  'PY  - 2022/05//\r\nKW  - Imaging\r\nKW  - Biology\r\nDO  - https://doi.org/10.1000/Hello\r\n' +
  'AB  - First line,\r\n  second line.\r\nSP  - 23\r\nEP  - 37\r\nER  -\r\n'
const article: Article = { title: '=SUM(A1:A4)', authors: ['Zoë'], access: 'Abstract only', abstract: 'A & B <script>alert(1)</script>',
  year: 2023, venue: 'Science', addedAt: 0, origin: 'web', id: 'x', projects: ['general'], starred: false,
  runs: [{ id: 'run', projectId: 'general', title: 'Trial', notes: 'Analysis' }, { id: 'other', projectId: 'other', title: 'Private', notes: 'Private note' }] }

describe('local reference management', () => {
  it('keeps local import labels out of publication fields in both file formats', () => {
    for (const venue of ['User-provided PDF', 'Imported PDF']) {
      const items: Article[] = [{ ...article, origin: 'local', venue }]
      for (const ris of [true, false]) expect(bibliography(items, [], ris)).not.toContain(venue)
    }
  })
  it('parses nested BibTeX fields, quoted author lists and multiple RIS tags without opening attachments', () => {
    const { records } = parseReferences(bib, false)
    expect(records).toHaveLength(2)
    expect(records[0].paper).toMatchObject({ title: 'A nested title & testing', year: 2022, authors: ['Doe, Jane', 'Ng, Ana'],
      abstract: 'First line, second line.', doi: '10.1000/Hello', venue: 'Sample Journal' })
    expect(records[1].details).toMatchObject({ type: 'book', publisher: 'Press', isbn: '998' })
    expect(JSON.stringify(records)).not.toContain('private')
    const second = parseReferences(ris, true).records[0]
    expect(second.details).toMatchObject({ type: 'article', pages: '23--37', tags: ['Imaging', 'Biology'] })
    expect(second.paper).toMatchObject({ year: 2022, authors: records[0].paper.authors, abstract: records[0].paper.abstract })
    expect(() => parseReferences('@article{key,title={bad', false)).toThrow(/unmatched/)
    expect(() => parseReferences('TY  - BOOK\nER  -', true)).toThrow(/titles/)
  })

  it('round-trips imported records through the project library, BibTeX and RIS', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'po-refs-'))
    try {
      const records = parseReferences(bib, false).records
      const workspace = new ResearchStore(root)
      const papers = records.map(r => r.paper)
      const articles = await workspace.addRecords('general', papers)
      const [duplicate] = await workspace.addRecords('general', [parseReferences(ris, true).records[0].paper])
      expect(duplicate.id).toBe(articles[0].id)
      const metadata = records.map((r, i) => ({ ...r.details, id: articles[i].id }))
      for (const asRis of [true, false]) {
        const output = bibliography(articles, metadata, asRis)
        const after = parseReferences(output, asRis).records
        expect(after[0].paper).toEqual(records[0].paper)
        expect(after[0].details.tags).toEqual(['Imaging', 'Biology'])
        expect(after[1].details.type).toBe('book')
        expect(after[1].details.publisher).toBe('Press')
      }
    } finally { await fs.rm(root, { recursive: true, force: true }) }
  })

  it('persists bulk edits and isolates labels across projects even after reimport', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'po-labels-'))
    try {
      const file = join(root, 'refs.json')
      const store = new ReferenceStore(file)
      const change = { projectId: 'p', ids: ['a', 'b'], remove: false, value: 'Methods', kind: 'collections' as const }
      await Promise.all([
        store.edit('p', list => labelReferences(list, change)),
        store.edit('p', list => labelReferences(list, { ...change, kind: 'tags', value: 'Review' })),
        store.edit('p', list => mergeReferences(list, [{ id: 'b', collections: [], tags: ['New'] }]))
      ])
      const reloaded = new ReferenceStore(file)
      expect(await reloaded.edit('other')).toEqual([])
      expect(await reloaded.edit('p', list => labelReferences(list, { ...change, ids: ['a'], remove: true }))).toEqual([
        { id: 'a', collections: [], tags: ['Review'] }, { id: 'b', collections: ['Methods'], tags: ['Review', 'New'] }
      ])
    } finally { await fs.rm(root, { recursive: true, force: true }) }
  })
})

describe('document exports', () => {
  it('builds WordprocessingML and SpreadsheetML with escaped Unicode, no formulas and no truncation', () => {
    const data = referenceTable('Project', [{ ...article, abstract: article.abstract + '東京'.repeat(25000) + 'End' }], [])
    const word = unzipSync(renderDocument(data, 'docx'))
    const sheet = unzipSync(renderDocument(data, 'xlsx'))
    const document = strFromU8(word['word/document.xml'])
    const grid = strFromU8(sheet['xl/worksheets/sheet1.xml'])
    for (const xml of [grid, document]) {
      expect(xml).toContain('&amp; B &lt;script&gt;')
      expect(xml).toContain('Zoë')
      expect(xml).toContain('End')
      expect(xml.match(/東/g)).toHaveLength(25000)
    }
    expect(grid).toContain('t="inlineStr"')
    expect(grid).not.toContain('<f>')
    expect(grid).toContain('=SUM(A1:A4)')
    expect(strFromU8(word['_rels/.rels'])).toContain('Target="word/document.xml"')
    expect(strFromU8(sheet['xl/_rels/workbook.xml.rels'])).toContain('Target="worksheets/sheet1.xml"')
  })

  it('preserves review citations and headings without copying raw HTML, local links or TeX commands', () => {
    const data = reviewTable('Review', '# Example\n\n## Results\n\nA &amp; B [1]\n\n## References\n\n' +
      '[1] [A paper](<https://doi.org/10.1000/x>) — 10.1000/x · **Full text** · [Open PDF](<papers/file.pdf>)')
    expect(data.rows).toEqual([['Results', 'A & B [1]'], ['References', '[1] A paper — 10.1000/x · Full text']])
    expect(renderDocument(data, 'md').toString()).toContain('## Results')
    data.rows.push(['Text', '<script> & \\input{evil} #'])
    const tex = renderDocument(data, 'tex').toString()
    expect(tex).toContain('\\textbackslash{}input\\{evil\\}')
    expect(tex).not.toContain('\\input{')
    const html = renderDocument(data, 'pdf').toString()
    expect(html).toContain("default-src 'none'")
    expect(html).not.toContain('<script>')
  })

  it('includes only the selected project’s reading notes and matrix evidence', () => {
    const note: StudioNote = { id: 'n', projectId: 'general', body: 'Observation', createdAt: 0, updatedAt: 0,
      sources: [{ articleId: 'x', page: 4, quote: 'Quoted sentence' }] }
    const notes = noteTable('general', 'Title', [article], [note, { ...note, body: 'Private text', projectId: 'other' }])
    expect(notes.rows).toHaveLength(2)
    expect(JSON.stringify(notes)).not.toContain('Private')
    expect(notes.rows[0][2]).toContain('p. 4 · Quoted sentence')
    const table = matrixTable([article], { id: 'm', projectId: 'general', mode: 'matrix', createdAt: 0,
      prompt: 'Questions', scope: ['x'], items: [{ title: 'Finding', answer: 'Value', method: 'Survey',
        sources: [{ articleId: 'x', location: 'Page 5', text: 'Passage' }] }] })
    expect(table.rows[0][5]).toContain('Page 5 · Passage')
    expect(table.rows[0][2]).toBe('Survey')
  })
})
