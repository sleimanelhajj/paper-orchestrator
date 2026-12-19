import { strToU8, zipSync } from 'fflate'
import type { ExportFormat } from '../shared/references'

export type DocumentFormat = Exclude<ExportFormat, 'bib' | 'ris'>
export interface ExportTable {
  title: string
  columns: string[]
  rows: string[][]
  /** Rows are [heading, body] paragraphs, e.g. a saved review. */
  prose?: boolean
}

function xml(s: string): string {
  return s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF\uD800-\uDFFF]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const pkg = 'http://schemas.openxmlformats.org/package/2006'
const office = 'http://schemas.openxmlformats.org/officeDocument/2006'
const rels = (pairs: string[][]): string => '<Relationships xmlns="' + pkg + '/relationships">' +
  pairs.map(([type, target], i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + office +
    '/relationships/' + type + '" Target="' + target + '"/>').join('') + '</Relationships>'

function pack(main: string, parts: Record<string, string>, types: Record<string, string>): Buffer {
  const files = {
    '[Content_Types].xml': '<Types xmlns="' + pkg + '/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      Object.entries(types).map(([path, type]) => '<Override PartName="/' + path +
        '" ContentType="application/vnd.openxmlformats-officedocument.' + type + '+xml"/>').join('') + '</Types>',
    '_rels/.rels': rels([['officeDocument', main]]), ...parts
  }
  const encoded = Object.entries(files).map(([path, value]) => [path, strToU8(declaration + value)])
  return Buffer.from(zipSync(Object.fromEntries(encoded), { level: 6 }))
}

// Inline strings keep titles such as "=SUM(...)" literal and avoid external relationships.
function workbook(data: ExportTable): Buffer {
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const width = data.columns.map((name, i) => /^(year|date|page|volume|issue|type)$/i.test(name) ? 15 : i < 2 ? 50 : 35)
  const cols = width.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>')
  const rows: string[] = []
  const letter = (i: number): string => String.fromCharCode(65 + i)
  for (const row of [data.columns, ...data.rows]) {
    // Excel has a hard cell length limit. Keep long notes in consecutive rows.
    const cells = row.map(v => v.match(/[\s\S]{1,15000}/gu) ?? [''])
    const n = Math.max(...cells.map(c => c.length))
    for (let part = 0; part < n; part++) {
      const r = rows.length + 1
      const values = cells.map(c => c[part] || '')
      const lines = Math.max(1, ...values.map((s, i) => s.split('\n').reduce((sum, p) => sum + Math.ceil((p.length + 1) / width[i]), 0)))
      rows.push('<row r="' + r + '" ht="' + Math.min(390, 15 * lines + 10) + '" customHeight="1">' +
        values.map((v, i) => '<c r="' + letter(i) + r + '" s="' + (r === 1 ? 1 : 0) +
          '" t="inlineStr"><is><t xml:space="preserve">' + xml(v) + '</t></is></c>').join('') + '</row>')
    }
  }
  const range = 'A1:' + letter(data.columns.length - 1) + rows.length
  return pack('xl/workbook.xml', {
    'xl/workbook.xml': '<workbook xmlns="' + ns + '" xmlns:r="' + office + '/relationships"><sheets><sheet name="Research" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': rels([['worksheet', 'worksheets/sheet1.xml'], ['styles', 'styles.xml']]),
    'xl/worksheets/sheet1.xml': '<worksheet xmlns="' + ns + '"><dimension ref="' + range + '"/>' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<cols>' + cols.join('') + '</cols><sheetData>' + rows.join('') + '</sheetData><autoFilter ref="' + range + '"/></worksheet>',
    'xl/styles.xml': '<styleSheet xmlns="' + ns + '">' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF203F5E"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2">' + [0, 1].map(i => '<xf numFmtId="0" fontId="' + i + '" fillId="' + (i * 2) + '" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>').join('') +
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
  }, { 'xl/workbook.xml': 'spreadsheetml.sheet.main', 'xl/worksheets/sheet1.xml': 'spreadsheetml.worksheet',
    'xl/styles.xml': 'spreadsheetml.styles' })
}

interface Block { level: 0 | 1 | 2; text: string; label?: string }
function blocks(data: ExportTable): Block[] {
  const out: Block[] = [{ level: 1, text: data.title }]
  let previous = ''
  for (const [i, row] of data.rows.entries()) {
    const heading = data.prose ? row[0] : (i + 1) + '. ' + row[0]
    if (heading && heading !== previous) out.push({ level: 2, text: heading })
    previous = heading
    for (let j = 1; j < row.length; j++) {
      if (row[j]) out.push({ level: 0, label: data.prose ? undefined : data.columns[j], text: row[j] })
    }
  }
  return out
}

function word(parts: Block[]): Buffer {
  const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const styleIds = ['Normal', 'Title', 'Heading1']
  const styles = styleIds.map((name, i) => '<w:style w:type="paragraph" w:styleId="' + name + '"' + (!i ? ' w:default="1"' : '') +
    '><w:name w:val="' + (i === 2 ? 'heading 1' : name) + '"/><w:qFormat/><w:pPr>' +
    (i ? '<w:keepNext/>' : '') + '<w:spacing w:before="' + (i === 2 ? 240 : 0) + '" w:after="130" w:line="300" w:lineRule="auto"/>' +
    (i === 2 ? '<w:outlineLvl w:val="0"/>' : '') + '</w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>' +
    (i ? '<w:b/>' : '') + '<w:color w:val="' + (i ? '1B4C78' : '232F43') + '"/><w:sz w:val="' + [22, 40, 28][i] +
    '"/></w:rPr></w:style>').join('')
  const body = parts.map(p => '<w:p><w:pPr><w:pStyle w:val="' + styleIds[p.level] + '"/></w:pPr>' +
    (p.label ? '<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">' + xml(p.label) + '  </w:t></w:r>' : '') +
    '<w:r>' + p.text.split(/\r?\n/).map(line => '<w:t xml:space="preserve">' + xml(line) + '</w:t>').join('<w:br/>') + '</w:r></w:p>').join('')
  return pack('word/document.xml', {
    'word/document.xml': '<w:document xmlns:w="' + ns + '"><w:body>' + body +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1220" w:right="1300" w:bottom="1220" w:left="1300" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>',
    'word/styles.xml': '<w:styles xmlns:w="' + ns + '">' + styles + '</w:styles>',
    'word/_rels/document.xml.rels': rels([['styles', 'styles.xml']])
  }, { 'word/document.xml': 'wordprocessingml.document.main', 'word/styles.xml': 'wordprocessingml.styles' })
}

function tex(s: string): string {
  const special: Record<string, string> = { '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' }
  return s.replace(/[\\~^{}#%$&_]/g, ch => special[ch] ?? '\\' + ch).replace(/\r?\n/g, '\n\n')
}
const md = (s: string): string => xml(s).replace(/([\\*_[\]\x60#|])/g, '\\$1').replace(/\r?\n/g, '  \n')

/** PDF uses an isolated Chromium print step in the main process. Only emit
 * escaped, local markup here. Never load a saved review's HTML or scripts. */
export function renderDocument(data: ExportTable, format: DocumentFormat): Buffer {
  if (!data.rows.length) throw new Error('There is nothing to export yet.')
  if (format === 'xlsx') return workbook(data)
  const parts = blocks(data)
  if (format === 'docx') return word(parts)
  if (format === 'md') return Buffer.from(parts.map(p => (p.level ? '#'.repeat(p.level) + ' ' : '') +
    (p.label ? '**' + md(p.label) + '**  ' : '') + md(p.text)).join('\n\n') + '\n')
  if (format === 'tex') return Buffer.from([
    '% Compile with XeLaTeX or LuaLaTeX for Unicode text.',
    '\\documentclass[11pt,a4paper]{article}', '\\usepackage{fontspec}', '\\usepackage[margin=25mm]{geometry}',
    '\\setlength{\\parindent}{0pt}', '\\setlength{\\parskip}{0.65em}', '\\sloppy', '\\begin{document}',
    ...parts.map(p => p.level ? '\\' + (p.level === 1 ? 'section' : 'subsection') + '*{' + tex(p.text) + '}' :
      (p.label ? '\\textbf{' + tex(p.label) + '}\\quad ' : '') + tex(p.text)), '\\end{document}\n'
  ].join('\n\n'))
  return Buffer.from('<!doctype html><html><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'">' +
    '<style>@page{size:A4;margin:21mm 22mm}body{font:11pt/1.5 "Segoe UI",sans-serif;color:#24324a;overflow-wrap:anywhere}' +
    'h1,h2{break-after:avoid;font:600 16pt/1.24 Georgia,serif;color:#1b4c78;margin:1.25em 0 .5em}' +
    'h1{font-size:23pt;margin:0 0 1em;border-bottom:1pt solid #ccd9e5;padding-bottom:.6em}p{white-space:pre-wrap;margin:.6em 0;widows:3;orphans:3}' +
    'b{color:#354c62;margin-right:.75em}</style></head><body>' + parts.map(p => {
      const tag = p.level ? 'h' + p.level : 'p'
      return '<' + tag + ' dir="auto">' + (p.label ? '<b>' + xml(p.label) + '</b>' : '') + xml(p.text) + '</' + tag + '>'
    }).join('') + '</body></html>')
}
