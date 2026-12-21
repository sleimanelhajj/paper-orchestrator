import { useEffect, useState, type ReactNode } from 'react'
import { PROVIDERS, available, providerStatus } from '../../../shared/providers'
import { useStore } from '../store'
import type { ProviderId, Role } from '../../../shared/ipc'

/* ---------- page scaffolding ---------- */

export function Page({ title, lead, actions, children }: { title: ReactNode; lead?: ReactNode; actions?: ReactNode; children: ReactNode }): JSX.Element {
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{title}</h1>
          {lead && <div className="lead">{lead}</div>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </div>
  )
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }): JSX.Element {
  return (
    <div className="field">
      <label className="field-label" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  )
}

export function Switch({ checked, onChange, label, hideLabel }: { checked: boolean; onChange: (v: boolean) => void; label: string; hideLabel?: boolean }): JSX.Element {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={hideLabel ? label : undefined} />
      <span className="track" aria-hidden />
      {!hideLabel && <span>{label}</span>}
    </label>
  )
}

export function ProviderPicker({ value, onChange }: { value: ProviderId; onChange: (v: ProviderId) => void }): JSX.Element {
  const { state: { tools } } = useStore()
  return (
    <div className="provider" role="radiogroup" aria-label="Write with">
      {PROVIDERS.map(({ id, name }) => (
        <button key={id} type="button" role="radio" aria-checked={value === id && available(tools, id)}
          disabled={!available(tools, id)} onClick={() => onChange(id)}>
          <b>{name}</b>
          <small>{providerStatus(tools, id)}</small>
        </button>
      ))}
    </div>
  )
}

export function PathLine({ path, empty, onPick, pickLabel }: { path: string; empty: string; onPick: () => void; pickLabel: string }): JSX.Element {
  return (
    <div className="pathline">
      <button type="button" className="btn" onClick={onPick}>
        <Icon name="folder" />
        {pickLabel}
      </button>
      <span className={'path' + (path ? '' : ' empty')} title={path}>{path ? `\u200E${path}` : empty}</span>
    </div>
  )
}

/* ---------- icons (one stroke family) ---------- */

const PATHS: Record<string, ReactNode> = {
  library: <><path d="M2 2h2.5v12H2zM6.5 2h2v12h-2zM10 3l2.6-.5L15 13l-2.5.5z" /></>,
  chat: <><path d="M3 2h10a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 13 11H7l-4 3v-3a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 3 2Z"/><path d="M5 6.5h.1m2.9 0h.1m2.9 0h.1" strokeWidth="1.9"/></>,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  home: <><path d="m1.5 7 6.5-5.5L14.5 7M3 6v8h3.6V9.5h2.8V14H13V6" /></>,
  review: <><circle cx="6.8" cy="6.8" r="4.8" /><path d="M10.5 10.5 14.5 14.5M5 5.7h3.6M5 8h2" /></>,
  help: <><circle cx="8" cy="8" r="6.3" /><path d="M6 6a2 2 0 1 1 3.3 1.5Q8 8.2 8 9.1M8 11.5v.1" /></>,
  arrow: <path d="M2 8h11.5m-5-5 5 5-5 5" />,
  plus: <path d="M8 3v10M3 8h10" />,
  runs: <path d="M3 4h10M3 8h10M3 12h6" />,
  skills: <><path d="M10.5 2.5l3 3-7.5 7.5H3v-3z" /><path d="M9 4l3 3" /></>,
  setup: <><path d="M6.5 2.5h3M8 2.5v3" /><rect x="3.5" y="5.5" width="9" height="8" rx="1.5" /><path d="M6 9.5l1.5 1.5L10.5 8" /></>,
  settings: <><circle cx="8" cy="8" r="2" /><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6l1.4 1.4M11 11l1.4 1.4M3.6 12.4L5 11M11 5l1.4-1.4" /></>,
  folder: <path d="M2.5 4.5a1 1 0 0 1 1-1h3l1.5 1.5h4.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" />,
  file: <><path d="M4 2h5l3 3v9H4z" /><path d="M9 2v3h3" /></>,
  sun: <><circle cx="8" cy="8" r="2.6" /><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" /></>,
  moon: <path d="M12.5 9.5A5 5 0 0 1 6.5 3.5a5 5 0 1 0 6 6z" />,
  system: <><rect x="2" y="3" width="12" height="8" rx="1.2" /><path d="M6 13.5h4M8 11v2.5" /></>,
  pdf: <><path d="M4 2h5l3 3v9H4z" /><path d="M6 9h4M6 11.5h3" /></>,
  check: <path d="M3.5 8.5l3 3 6-7" />,
  trash: <><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" /></>,
  eye: <><path d="M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8z" /><circle cx="8" cy="8" r="1.8" /></>,
  upload: <><path d="M8 10.5V2.8M5 5.5l3-3 3 3" /><path d="M2.8 10v2.2a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1V10" /></>,
  key: <><circle cx="5.5" cy="10" r="2.2" /><path d="M7.1 8.4L12.5 3M10.8 4.7l1.3 1.3" /></>,
  download: <><path d="M8 2.8v7.7M5 7.5l3 3 3-3" /><path d="M2.8 10v2.2a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1V10" /></>,
  refresh: <><path d="M13 8a5 5 0 1 1-1.5-3.6" /><path d="M13 2.8v3h-3" /></>
}

export function Icon({ name, className }: { name: keyof typeof PATHS | string; className?: string }): JSX.Element {
  return (
    <svg className={'ic' + (className ? ' ' + className : '')} viewBox="0 0 16 16" aria-hidden>
      {PATHS[name]}
    </svg>
  )
}

export function BrandMark(): JSX.Element {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 2.5h6.5l3.5 3.5v9.5H4z" />
      <path d="M6.5 9h5M6.5 12h3.5" />
      <path d="M15.5 2.5L9.5 8.5" stroke="#f2b45a" />
    </svg>
  )
}

/* ---------- proof marks ---------- */

/** Blue-pencil tick: the stage is done. */
export function CheckMark(): JSX.Element {
  return (
    <svg viewBox="0 0 34 26" aria-hidden>
      <path d="M6 14l6.5 6.5L28 5" stroke="var(--pencil)" strokeWidth="2.3" />
    </svg>
  )
}

/** Three pencil dots: the stage is working right now. */
export function WorkingDots({ label = 'Working' }: { label?: string }): JSX.Element {
  return (
    <span className="dots" role="img" aria-label={label}>
      <i />
      <i />
      <i />
    </span>
  )
}

/** Red-pencil cross: the stage failed or was stopped. Red is reserved for this and for Stop. */
export function StrikeMark(): JSX.Element {
  return (
    <svg viewBox="0 0 34 26" aria-hidden>
      <path d="M10 6.5l14 13M24 6.5l-14 13" stroke="var(--red)" strokeWidth="2.3" />
    </svg>
  )
}

/** Small dash: skipped. */
export function SkipMark(): JSX.Element {
  return (
    <svg viewBox="0 0 34 26" aria-hidden>
      <path d="M10 13h14" stroke="var(--ink-3)" strokeWidth="2" />
    </svg>
  )
}

/* ---------- roles: one pencil each, weight shows model strength ---------- */

export const ROLE_INFO: Record<Role, { label: string; why: string; weight: number }> = {
  planner: { label: 'Planner', why: 'Plans the outline. Your strongest model.', weight: 3 },
  critic: { label: 'Critic', why: 'Reviews drafts and figures, then asks for fixes.', weight: 3 },
  writer: { label: 'Writer', why: 'Writes and revises the sections.', weight: 2 },
  researcher: { label: 'Researcher', why: 'Plans searches and picks real papers to cite.', weight: 2 },
  plotter: { label: 'Plotter', why: 'Writes the code that draws your figures.', weight: 2 },
  fast: { label: 'Quick jobs', why: 'Small parsing, like cleaning up titles. A cheap model is fine.', weight: 1.4 }
}

export const roleColor = (role: string): string => `var(--role-${role in ROLE_INFO ? role : 'fast'})`

/** A margin query mark in the role's pencil; stroke weight follows model strength. */
export function QueryMark({ role }: { role: string }): JSX.Element {
  const w = ROLE_INFO[role as Role]?.weight ?? 2
  return (
    <svg viewBox="0 0 20 20" aria-hidden>
      <circle cx="9" cy="9" r="6.2" strokeWidth={w} />
      <path d="M13.5 13.5l4 4" strokeWidth={w} />
    </svg>
  )
}

/* ---------- time ---------- */

export function useNow(active: boolean, ms = 1000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [active, ms])
  return now
}

/** 0:41, 3:12, 1:04:09 */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** 14 min 22 s */
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(s / 60)
  return m > 0 ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`
}

export function baseName(p: string): string {
  return p.split(/[\\/]/).filter(Boolean).pop() ?? p
}

/* ---------- theme ---------- */

export type ThemePref = 'light' | 'dark' | 'system'
const THEME_KEY = 'po-theme'

function applyTheme(pref: ThemePref): void {
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

export function initTheme(): void {
  applyTheme((localStorage.getItem(THEME_KEY) as ThemePref) || 'system')
}

export function ThemeSwitch(): JSX.Element {
  const [pref, setPref] = useState<ThemePref>(() => (localStorage.getItem(THEME_KEY) as ThemePref) || 'system')
  useEffect(() => {
    applyTheme(pref)
    localStorage.setItem(THEME_KEY, pref)
    if (pref !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = (): void => applyTheme('system')
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [pref])
  const opts: { v: ThemePref; label: string; icon: string }[] = [
    { v: 'light', label: 'Light', icon: 'sun' },
    { v: 'dark', label: 'Dark', icon: 'moon' },
    { v: 'system', label: 'Auto', icon: 'system' }
  ]
  return (
    <div className="theme" role="radiogroup" aria-label="Theme">
      {opts.map((o) => (
        <button key={o.v} type="button" role="radio" aria-label={o.label} aria-checked={pref === o.v} onClick={() => setPref(o.v)} title={o.v === 'system' ? 'Follow Windows' : o.label}>
          <Icon name={o.icon} />
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  )
}
