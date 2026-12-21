import type { Article } from '../shared/research'
import type { ReferenceDetails } from '../shared/references'
import { canonicalDoi, publicationVenue, escapeBib, uniqueKeys, type ScholarPaper } from './scholar'

type Kind = NonNullable<ReferenceDetails['type']>
type Entry = { type: string; key?: string; fields: Map<string, string[]> }
export type ParsedReference = { paper: ScholarPaper; details: Omit<ReferenceDetails, 'id'> }
const kinds: Record<Kind, string> = { article: 'JOUR', book: 'BOOK', incollection: 'CHAP', inproceedings: 'CONF', misc: 'GEN' }
const clean = (s: string): string => s.replace(/[\u0000-\u0020]+/g, ' ').trim()
const keyPattern = /^[a-z0-9_.:+-]{1,140}$/i
const add = (entry: Entry, field: string, value: string): void => {
  const values = entry.fields.get(field) ?? []
  if (value) values.push(clean(value))
  entry.fields.set(field, values)
}

function risEntries(input: string): Entry[] {
  const entries: Entry[] = []
  let item: Entry | undefined
  let field = ''
  for (const line of input.split(/\r\n?|\n/)) {
    const match = line.match(/^([A-Z0-9]{2})\s*-\s?(.*)$/)
    if (match?.[1] === 'TY') {
      item = { type: match[2].trim().toUpperCase(), fields: new Map() }
      entries.push(item)
    } else if (match?.[1] === 'ER') item = undefined
    else if (item && match) {
      field = match[1]
      add(item, field, match[2])
    } else if (item && line.trim()) {
      const values = item.fields.get(field)
      if (values?.length) values[values.length - 1] += ' ' + line.trim()
    }
  }
  return entries
}

// Scan balanced braced/quoted values, including nested case protection and
// concatenated strings. Ignore TeX instructions and local attachment paths.
function bibEntries(input: string): Entry[] {
  const entries: Entry[] = []
  const start = /@([a-z]+)\s*([{(])/gi
  const field = /([a-z0-9_.-]+)\s*=\s*/iy
  let i = 0
  const skip = (): void => {
    while (i < input.length && /[\s,]/.test(input[i])) i++
  }
  function part(): string {
    const open = input[i]
    if (open !== '{' && open !== '"') {
      const begin = i
      while (i < input.length && !/[\s,})#]/.test(input[i])) i++
      return input.slice(begin, i)
    }
    const begin = ++i
    let depth = 0
    for (; i < input.length; i++) {
      const ch = input[i]
      if (ch === '\\') { i++; continue }
      if (!depth && ch === (open === '{' ? '}' : '"')) return input.slice(begin, i++)
      if (ch === '{') depth++
      if (ch === '}' && depth) depth--
    }
    throw new Error('A BibTeX field has an unmatched brace or quote.')
  }
  let marker: RegExpExecArray | null
  while ((marker = start.exec(input))) {
    const type = marker[1].toLowerCase()
    if (/^(comment|string|preamble)$/.test(type)) continue
    i = start.lastIndex
    const begin = i
    while (i < input.length && !/[,})@]/.test(input[i])) i++
    if (input[i] !== ',') continue
    const item: Entry = { type, key: input.slice(begin, i).trim(), fields: new Map() }
    entries.push(item)
    for (;;) {
      skip()
      if (input[i] === '%') {
        while (i < input.length && input[i] !== '\n') i++
        continue
      }
      field.lastIndex = i
      const name = field.exec(input)
      if (!name) break
      i = field.lastIndex
      let value = part()
      skip()
      while (input[i] === '#') { i++; skip(); value += part(); skip() }
      add(item, name[1].toLowerCase(), value.replace(/\\([&%$#_])/g, '$1').replace(/[{}]/g, ''))
    }
    start.lastIndex = i
  }
  return entries
}

export function parseReferences(input: string, ris: boolean): { records: ParsedReference[]; skipped: number } {
  const raw = input.replace(/^\uFEFF/, '')
  const entries = ris ? risEntries(raw) : bibEntries(raw)
  if (entries.length > 5000) throw new Error('Import up to 5,000 references at a time.')
  const records: ParsedReference[] = []
  for (const { type, key, fields } of entries) {
    const all = (k: string): string[] => fields.get(k) ?? []
    const get = (...keys: string[]): string => {
      for (const k of keys) if (all(k)[0]) return all(k)[0]
      return ''
    }
    const title = get('TI', 'T1', 'CT', 'title')
    if (!title) continue
    const kind = (Object.keys(kinds) as Kind[]).find(k => k === type || kinds[k] === type) ??
      (/^(JFULL|EJOUR|MGZN)$/.test(type) ? 'article' : /^(CPAPER|conference)$/.test(type) ? 'inproceedings' : 'misc')
    const venue = get('JO', 'JF', 'T2', 'JA', 'journal', 'journaltitle', 'booktitle')
    const year = get('PY', 'Y1', 'DA', 'year', 'date').match(/\b\d{4}\b/)?.[0]
    const doi = get('DO', 'doi').replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '')
    const url = get('UR', 'url')
    const pages = get('pages') || [get('SP'), get('EP')].filter(Boolean).join('--')
    const authors = ris ? (all('AU').length ? all('AU') : all('A1')) : get('author').split(/\s+and\s+/i).filter(Boolean)
    const tags = [...new Set([...all('KW'), ...get('keywords').split(/[,;]/)].map(clean).filter(Boolean))]
    const serial = get('SN')
    const details = {
      type: kind, key: key && keyPattern.test(key) ? key : undefined,
      tags, collections: [], volume: get('VL', 'volume'), number: get('IS', 'number', 'issue'), pages,
      url: /^https?:\/\/\S+$/i.test(url) ? url : undefined, publisher: get('PB', 'publisher'),
      isbn: get('isbn') || (kind === 'book' ? serial : ''), issn: get('issn') || (kind !== 'book' ? serial : '')
    }
    const paper: ScholarPaper = {
      source: 'local', title, authors, venue, year: year ? Number(year) : null, citationCount: 0,
      doi: /^10\.\d{4,9}\/[^\s{}]+$/i.test(doi) ? doi : undefined,
      abstract: get('AB', 'N2', 'abstract'), journal: kind === 'article' ? venue : undefined,
      volume: details.volume, pages
    }
    records.push({ paper, details })
  }
  if (!records.length) throw new Error('No records with titles were found. Choose a UTF-8 RIS or BibTeX file.')
  return { records, skipped: entries.length - records.length }
}

export function bibliography(articles: Article[], metadata: ReferenceDetails[], ris: boolean): string {
  const details = new Map(metadata.map(d => [d.id, d]))
  const keys = uniqueKeys(articles.map((a, i) => {
    const key = details.get(a.id)?.key
    if (key && keyPattern.test(key)) return key
    const author = (a.authors[0] ?? '').split(',')[0].split(' ').at(-1)?.normalize('NFD').replace(/[^a-z]/gi, '')
    return (author || 'Ref') + (a.year ?? 'nd') + '_' + (i + 1)
  }))
  return articles.map((a, i) => {
    const d = details.get(a.id)
    const venue = publicationVenue(a.venue)
    const type = d?.type ?? (venue && a.origin === 'web' ? 'article' : 'misc')
    const year = a.year?.toString()
    const doi = canonicalDoi(a.doi)
    if (ris) {
      const [first, last] = d?.pages?.split(/\s*[-–]+\s*/, 2) ?? []
      const field = (k: string, v?: string): string => v ? k + '  - ' + clean(v) + '\r\n' : ''
      return field('TY', kinds[type]) + field('TI', a.title) + a.authors.map(v => field('AU', v)).join('') +
        field('PY', year) + field(type === 'article' ? 'JO' : 'T2', venue) + field('DO', doi) + field('UR', d?.url) +
        field('VL', d?.volume) + field('IS', d?.number) + field('SP', first) + field('EP', last) + field('PB', d?.publisher) +
        field('SN', d?.isbn || d?.issn) + field('AB', a.abstract) + (d?.tags ?? []).map(t => field('KW', t)).join('') + 'ER  -\r\n'
    }
    const fields: Record<string, string | undefined> = {
      title: a.title, author: a.authors.join(' and '), year, [type === 'article' ? 'journal' : 'booktitle']: venue,
      doi, url: d?.url, volume: d?.volume, number: d?.number, pages: d?.pages,
      publisher: d?.publisher, isbn: d?.isbn, issn: d?.issn, keywords: d?.tags.join(', '), abstract: a.abstract
    }
    const lines = Object.entries(fields).filter(([, v]) => v).map(([k, v]) => {
      const value = escapeBib(clean(v!))
      return '  ' + k + ' = {' + (k === 'title' ? '{' + value + '}' : value) + '}'
    })
    return '@' + type + '{' + keys[i] + ',\n' + lines.join(',\n') + '\n}\n'
  }).join(ris ? '\r\n' : '\n')
}
