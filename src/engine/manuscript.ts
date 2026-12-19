import { promises as fs } from 'node:fs'
import { basename, extname } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { Parser } from 'htmlparser2'
import { readLocalPdf, extractPdf } from './pdf'
import type { Draft, DraftPage } from '../shared/peer'

export const clean = (s: unknown): string => typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : ''
const excluded = new Set(('than this with from that these those other using were have also study studies results paper research analysis through ' +
  'which each into their where between when model approach more been however shown methods findings data proposed work based first abstract introduction ' +
  'used across both our under show proposed authors novel existing most evaluate address previous different present conclusion within performance ' +
  'during following only section among new manuscript contribution experimental such provide whether compare table figure method multiple over they').split(' '))

export function keywords(text: string): string[] {
  const freq = new Map<string, number>()
  const terms = text.toLowerCase().replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|\\\w+/g,' ')
    .match(/[\p{L}][\p{L}\p{N}–-]{2,40}/gu) ?? []
  for (const t of terms) {
    if (excluded.has(t) || t.length < 4 && !/\d/.test(t)) continue
    freq.set(t,(freq.get(t) ?? 0)+1)
  }
  return [...freq].sort((a,b) => b[1]-a[1]).map(r => r[0])
}

/** Predict only short search terms locally. The user can edit every term before it leaves the app. */
export function suggestedQueries(text: string): string[] {
  const body = text.split(/\n\s*(?:references|bibliography)\b/i)[0].slice(0, 50000)
  const repeated = keywords(body.slice(0, 1900) + ' ' + body)
  const head = keywords(body.slice(0, 1700)).filter(w => repeated.indexOf(w) >= 0 && repeated.indexOf(w) < 18)
  const combine = (words: string[]) => [...new Set(words)].slice(0,5).join(' ').slice(0,120).trim()
  return [...new Set([combine(head),combine(repeated),combine([...repeated.slice(0,2), ...repeated.slice(5,8)])])]
    .filter(q => q.split(' ').length >= 2)
}

function wordBody(bytes: Buffer): string {
  const name = 'word/document.xml'
  let count = 0
  const contents = unzipSync(bytes, { filter: f => f.name === name && ++count === 1 && f.originalSize <= 10 * 1024 * 1024 })
  if (!contents[name]) throw new Error('Choose an unencrypted DOCX with a readable document body.')
  let text = '', take = false, deleted = 0
  const parser = new Parser({
    onopentag(tag) {
      if (tag === 'w:del' || tag === 'w:moveFrom') deleted++
      if (tag === 'w:t') take = true
      if (tag === 'w:tab' || tag === 'w:br') text += ' '
    },
    ontext(s) { if (take && !deleted) text += s },
    onclosetag(tag) {
      if (tag === 'w:del' || tag === 'w:moveFrom') deleted--
      if (tag === 'w:t') take = false
      if (tag === 'w:p') text += '\n'
    }
  },{ xmlMode: true, decodeEntities: true })
  parser.end(strFromU8(contents[name]))
  return text
}

export function draftText(name: string, text: string): Draft {
  const pages: DraftPage[] = []
  const source = text.trim().replace(/\r\n?/g,'\n')
  let rest = source.slice(0,160000)
  while (rest && pages.length < 100) {
    let end = Math.min(4000, rest.length)
    if (rest.length > end) {
      const boundary = rest.lastIndexOf('\n', end)
      const word = rest.lastIndexOf(' ',end)
      end = boundary > 2700 ? boundary : word > 2700 ? word : end
    }
    const number = pages.length + 1
    pages.push({ number, label: 'Section ' + number, text: rest.slice(0,end).trim() })
    rest = rest.slice(end).trimStart()
  }
  return { name, pages, truncated: !!rest || source.length > 160000, terms: suggestedQueries(source) }
}

export async function readDraft(file: string, signal: AbortSignal): Promise<Draft> {
  const ext = extname(file).toLowerCase()
  const name = basename(file)
  let draft: Draft
  if (ext === '.pdf') {
    const pdf = await extractPdf(await readLocalPdf(file, signal), signal)
    let remaining = 160000
    const pages = pdf.pages.map((original, i) => {
      const text = original.trim().slice(0, Math.max(0, remaining))
      remaining -= original.trim().length
      return { number: i + 1, label: 'Page ' + (i + 1), text }
    }).filter(p => p.text)
    draft = { name, pages, truncated: pdf.clipped || pages.length < pdf.total || remaining < 0,
      terms: suggestedQueries(pages.map(p => p.text).join('\n')) }
  } else {
    const stat = await fs.lstat(file)
    if (!stat.isFile() || !['.docx','.txt','.md','.markdown','.tex'].includes(ext) || stat.size > (ext === '.docx' ? 32 : 4) * 1024 * 1024)
      throw new Error('Choose a PDF, DOCX (up to 32 MB), Markdown, LaTeX or plain text document (up to 4 MB).')
    const data = await fs.readFile(file, { signal })
    if (ext !== '.docx' && data.includes(0)) throw new Error('Save the draft as UTF-8 text or upload a DOCX.')
    draft = draftText(name, ext === '.docx' ? wordBody(data) : data.toString('utf8'))
  }
  if (draft.pages.map(p => p.text).join('').trim().length < 80) throw new Error('The file has too little readable text. Try pasting the draft or choose a text-based copy.')
  return draft
}
