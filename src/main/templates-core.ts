import type { TemplateInfo, VenueKind } from '../shared/ipc'

/** Optional metadata file in a template folder. */
export interface TemplateMeta {
  draft?: boolean
  name?: string
  kind?: VenueKind
  field?: string
  summary?: string
  /** Set when the official style only builds with pdfLaTeX (tectonic is XeTeX-based). */
  engine?: 'pdflatex'
}

const KIND_LABEL: Record<VenueKind, string> = { conference: 'Conference', journal: 'Journal' }

/** Builds the picker entry from the folder id and its template.json (if any). */
export function templateInfo(id: string, builtIn: boolean, meta: TemplateMeta | null): TemplateInfo {
  const base = (typeof meta?.name === 'string' && meta.name.trim()) || templateDisplayName(id)
  const kind = meta?.kind === 'conference' || meta?.kind === 'journal' ? meta.kind : undefined
  return {
    id,
    builtIn,
    ...(meta?.draft === true ? { draft: true } : {}),
    ...(meta?.engine === 'pdflatex' ? { engine: meta.engine } : {}),
    name: kind ? `${base} (${KIND_LABEL[kind]})` : base,
    kind,
    field: typeof meta?.field === 'string' && meta.field.trim() ? meta.field.trim() : undefined,
    summary: typeof meta?.summary === 'string' && meta.summary.trim() ? meta.summary.trim() : undefined
  }
}

/** Parses template.json leniently; a broken file just means no metadata. */
export function parseTemplateMeta(text: string | null): TemplateMeta | null {
  if (!text) return null
  try {
    const v = JSON.parse(text)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as TemplateMeta) : null
  } catch {
    return null
  }
}

export function templateDisplayName(id: string): string {
  const m = /^(cvpr|iclr)(\d{4})$/i.exec(id)
  return m ? `${m[1].toUpperCase()} ${m[2]}` : id
}
