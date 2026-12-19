import { join } from 'node:path'
import type { Article } from '../shared/research'
import type { Decision, Flow, MonitorAction, Protocol, ScreeningRow } from '../shared/monitor'
import { normalizeTitle } from './scholar'
import { writeJSON, writeText } from './util'

type Identity = Pick<Article, 'title' | 'doi' | 'year'>
function doi(value?: string): string {
  return (value || '').trim().toLowerCase().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/, '')
}

// Keep conflicting DOIs separate. Unidentified records can match by normalized
// title, provided known publication years agree.
export function matchPaper(a: Identity, b: Identity): 'DOI' | 'Title' | undefined {
  if (doi(a.doi) && doi(b.doi)) return doi(a.doi) === doi(b.doi) ? 'DOI' : undefined
  if (a.year && b.year && a.year !== b.year) return
  const title = normalizeTitle(a.title)
  if (title.length >= 10 && title === normalizeTitle(b.title)) return 'Title'
}

export function screen(articles: Article[], decisions: Decision[]): ScreeningRow[] {
  const last = new Map(decisions.map(d => [d.id, d]))
  const byDoi = new Map<string, Article>()
  const byTitle = new Map<string, Article[]>()
  const rows: ScreeningRow[] = []
  for (const a of articles) {
    const key = doi(a.doi)
    const title = normalizeTitle(a.title)
    const group = byTitle.get(title) ?? []
    const duplicate = (key && byDoi.get(key)) || group.find(b => matchPaper(a, b))
    const current = last.get(a.id) ?? { id: a.id, verdict: 'pending', reason: '', at: 0 }
    rows.push({ ...current, duplicateOf: duplicate?.id, match: duplicate && matchPaper(a, duplicate) })
    if (!duplicate) {
      if (key) byDoi.set(key, a)
      if (title.length >= 10) {
        group.push(a)
        byTitle.set(title, group)
      }
    } else if (!duplicate.doi && key) {
      // Keep a learned DOI for later comparisons without editing the library.
      const linked = { ...duplicate, doi: key }
      group[group.indexOf(duplicate)] = linked
      byDoi.set(key, linked)
    }
  }
  return rows
}

export function summarize(rows: ScreeningRow[]): Flow {
  const unique = rows.filter(row => !row.duplicateOf)
  const n = (v: Decision['verdict']): number => unique.filter(row => row.verdict === v).length
  const screened = unique.length - n('pending')
  const sought = screened - n('excluded')
  return { identified: rows.length, duplicates: rows.length - unique.length, pending: n('pending'), screened,
    excluded: n('excluded'), sought, unavailable: n('unavailable'), eligible: n('eligible'),
    assessed: n('included') + n('rejected'), rejected: n('rejected'), included: n('included') }
}

export function protocol(input: Protocol): Protocol {
  if (typeof input.include !== 'string' || typeof input.exclude !== 'string' || !input.include.trim() ||
      !input.exclude.trim() || input.include.length > 3000 || input.exclude.length > 3000)
    throw new Error('Enter inclusion and exclusion criteria, up to 3,000 characters each.')
  return { include: input.include.trim(), exclude: input.exclude.trim() }
}

export function decide(criteria: Protocol, rows: ScreeningRow[], input: Extract<MonitorAction, {type:'decide'}>): Decision {
  protocol(criteria)
  const row = rows.find(r => r.id === input.id && !r.duplicateOf)
  const { verdict } = input
  if (!row || !['pending', 'eligible', 'excluded', 'unavailable', 'rejected', 'included'].includes(verdict) ||
      typeof input.reason !== 'string' || input.reason.length > 1000) throw new Error('Choose a paper and a screening decision.')
  if (!input.reason.trim() && ['excluded', 'unavailable', 'rejected'].includes(verdict))
    throw new Error('Record a reason before excluding a paper.')
  if (['included', 'rejected', 'unavailable'].includes(verdict) && ['pending', 'excluded'].includes(row.verdict))
    throw new Error('Advance the paper to full-text assessment first.')
  return { id: input.id, verdict, reason: input.reason.trim(), at: Date.now() }
}

export function diagram(flow: Flow): string {
  const steps = [
    ['Records identified', flow.identified, 'Duplicates removed', flow.duplicates],
    ['Unique records', flow.identified - flow.duplicates, 'Awaiting screening', flow.pending],
    ['Records screened', flow.screened, 'Title or abstract excluded', flow.excluded],
    ['Full reports sought', flow.sought, 'Not retrieved', flow.unavailable],
    ['Reports available or pending', flow.sought - flow.unavailable, 'Awaiting assessment', flow.eligible],
    ['Full reports assessed', flow.assessed, 'Full reports excluded', flow.rejected],
    ['Reports included', flow.included]
  ]
  const box = (x: number, y: number, text: string, count: number | string, color: string): string =>
    '<rect x="' + x + '" y="' + y + '" width="328" height="52" rx="7" fill="' + color + '" stroke="#bfcee2"/>' +
    '<text x="' + (x + 14) + '" y="' + (y + 32) + '">' + text + '</text><text x="' + (x + 310) +
    '" text-anchor="end" font-weight="bold" y="' + (y + 32) + '">' + count + '</text>'
  return '<svg xmlns="http://www.w3.org/2000/svg" width="780" height="654" viewBox="0 0 780 654" font-family="Arial,sans-serif" font-size="16" fill="#18345c">' +
    '<rect width="780" height="654" fill="white"/><text x="25" y="37" font-weight="bold" font-size="21">PRISMA-style screening flow</text>' +
    steps.map(([label, n, exit, count], i) => {
      const y = i * 82 + 62
      return box(24, y, String(label), n, i === 6 ? '#d0f3e4' : '#edf5ff') +
        (exit ? '<path d="M188 ' + (y + 52) + 'v26m-4 -5l4 5l4 -5M352 ' + (y + 26) +
        'h70m-6 -4l6 4l-6 4" stroke="#416194" stroke-width="2" fill="none"/>' +
        box(426, y, String(exit), count, '#f6f8fc') : '')
    }).join('') + '<text x="25" y="636" font-size="14">Counts refer to records in the project library. Multiple reports can describe one study.</text></svg>'
}

function csv(values: unknown[]): string {
  return values.map(v => {
    const text = String(v ?? '')
    return '"' + (/^\s*[=+@-]|^[\t\r]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
  }).join(',')
}

export async function exportScreening(dir: string, articles: Article[], criteria: Protocol, history: Decision[]): Promise<void> {
  const rows = screen(articles, history)
  const flow = summarize(rows)
  const data = rows.map((r, i) => ({ ...r, title: articles[i].title, doi: articles[i].doi, year: articles[i].year }))
  await writeJSON(join(dir, 'screening.json'), { exportedAt: new Date().toISOString(), criteria, flow, records: data, history })
  await writeText(join(dir, 'screening.csv'), [csv(['ID', 'Title', 'DOI', 'Year', 'Decision', 'Reason', 'Decision date', 'Duplicate of', 'Matched by']),
    ...data.map(r => csv([r.id, r.title, r.doi, r.year, r.duplicateOf ? 'duplicate' : r.verdict, r.reason,
      r.at ? new Date(r.at).toISOString() : '', r.duplicateOf, r.match]))].join('\r\n'))
  await writeText(join(dir, 'flow.svg'), diagram(flow))
}
