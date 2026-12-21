/** Electron-free helpers for run folders and history, unit-tested. */
import type { RunSummary } from '../shared/ipc'

const ILLEGAL = /[<>:"/\\|?*\u0000-\u001f]/g
export function runTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  if (!title || title.length > 220 || /[\u0000-\u001f]/.test(title)) throw new Error('Enter a title of 1 to 220 characters.')
  return title
}
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

export function sanitizeTitle(title: string): string {
  let t = title.replace(ILLEGAL, ' ').replace(/\s+/g, ' ').trim()
  t = t.replace(/[. ]+$/, '')
  if (t.length > 60) t = t.slice(0, 60).trim().replace(/[. ]+$/, '')
  if (!t || RESERVED.test(t)) t = t ? `${t} paper` : 'Untitled paper'
  return t
}

const p2 = (n: number): string => String(n).padStart(2, '0')

/** "2026-12-18 1432 My Title" (local time). */
export function runFolderName(title: string, date: Date): string {
  const stamp = `${date.getFullYear()}-${p2(date.getMonth() + 1)}-${p2(date.getDate())} ${p2(date.getHours())}${p2(date.getMinutes())}`
  return `${stamp} ${sanitizeTitle(title)}`
}

/** Appends " (2)", " (3)" ... until `exists` says the name is free. */
export function uniqueName(base: string, exists: (name: string) => boolean): string {
  if (!exists(base)) return base
  for (let i = 2; ; i++) {
    const n = `${base} (${i})`
    if (!exists(n)) return n
  }
}

export function markStaleRuns(runs: RunSummary[]): { runs: RunSummary[]; changed: boolean } {
  let changed = false
  const out = runs.map((r) => {
    if (r.status === 'running') {
      changed = true
      return { ...r, status: 'failed' as const }
    }
    return r
  })
  return { runs: out, changed }
}

export function friendlyError(err: unknown, kind?: "auth" | "limit" | "cancel"): string {
  const e = err as { name?: string; message?: string } | undefined
  const msg = e?.message ?? String(err)
  switch (kind ?? e?.name) {
    case "cancel":
    case "CancelledError":
      return 'Run cancelled.'
    case "auth":
    case "ProviderAuthError":
      return `You are not signed in (or your session expired). Open Setup, sign in again, and retry. (${msg})`
    case "limit":
    case "ProviderLimitError":
      return `Your plan's usage limit was reached. Wait for it to reset or switch provider, then retry. (${msg})`
    default:
      return msg
  }
}
