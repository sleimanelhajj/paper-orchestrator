import { useEffect, useMemo, useRef, useState } from 'react'
import type { TemplateInfo } from '../../../shared/ipc'
import { Icon } from './ui'

const normalize = (s: string): string => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const label = (t: TemplateInfo): string => t.draft ? 'Draft' : t.builtIn ? 'Venue kit' : 'Custom'
const short = (t: TemplateInfo): string => t.name.replace(/ \((Conference|Journal)\)$/, '')

export default function VenuePicker({ templates, selected, onChange }: {
  templates: TemplateInfo[]; selected?: TemplateInfo; onChange: (id: string) => void
}): JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const [term, setTerm] = useState('')
  const [field, setField] = useState('')
  const [kind, setKind] = useState('')
  const [format, setFormat] = useState('')
  const [limit, setLimit] = useState(50)
  const fields = useMemo(() => [...new Set(templates.map(t => t.field).filter((s): s is string => !!s))].sort(), [templates])
  const index = useMemo(() => templates.map(t => ({
    t, title: normalize(short(t)), search: normalize([t.name, t.field, t.keywords, t.id].join(' '))
  })), [templates])
  const [open, setOpen] = useState(false)
  const matches = useMemo(() => {
    if (!open) return []
    const q = normalize(term)
    const words = q.split(' ')
    const score = (r: typeof index[number]): number => (q && r.title === q ? 0 : q && r.title.startsWith(q) ? 1 : 2) + (r.t.draft ? 0.5 : 0)
    return index.filter(({ t, search }) => (!kind || t.kind === kind) && (!field || t.field === field) &&
      (!format || label(t) === format) && words.every(w => search.includes(w)))
      .sort((a, b) => score(a) - score(b))
  }, [index, term, field, kind, format, open])
  useEffect(() => {
    setLimit(50)
    results.current?.scrollTo(0, 0)
  }, [term, field, kind, format])
  const reset = (): void => { setTerm(''); setKind(''); setField(''); setFormat(''); search.current?.focus() }
  return (
    <div className="field">
      <label className="field-label" htmlFor="np-tpl">Venue template</label>
      <button id="np-tpl" className="input chosen-venue" aria-haspopup="dialog" onClick={() => {
        setOpen(true)
        dialog.current?.showModal()
        search.current?.focus()
      }}><span>{selected ? short(selected) : 'Choose a venue'}</span><Icon name="review" /></button>
      {selected && <p className="hint"><b>{label(selected)} · {selected.kind ?? 'custom'}</b> · {selected.summary}</p>}
      <dialog className="venue-browser" aria-labelledby="venue-title" ref={dialog} onClose={() => setOpen(false)}>
        <div className="venue-header">
          <h2 id="venue-title">Choose a venue</h2>
          <button className="btn sm" onClick={() => dialog.current?.close()}>Cancel</button>
        </div>
        <p className="hint">Venue kits include specific guidance. Drafts use a subject layout. Check the current author instructions before submitting.</p>
        <input aria-label="Find a venue" ref={search} type="search" className="input" value={term} placeholder="Search by venue, abbreviation, topic or ISSN" onChange={e => setTerm(e.target.value)} />
        <div className="filters">
          <select className="input" aria-label="Venue type" value={kind} onChange={e => setKind(e.target.value)}>
            <option value="">All venues</option><option value="conference">Conferences</option><option value="journal">Journals</option>
          </select>
          <select className="input" aria-label="Field" value={field} onChange={e => setField(e.target.value)}>
            <option value="">All fields</option>{fields.map(f => <option key={f}>{f}</option>)}
          </select>
          <select className="input" aria-label="Format" value={format} onChange={e => setFormat(e.target.value)}>
            <option value="">All formats</option><option value="Venue kit">Venue kits</option><option value="Draft">Drafts</option>
            {templates.some(t => !t.builtIn) && <option value="Custom">Custom</option>}
          </select>
        </div>
        <div className="venue-header"><span role="status">{matches.length.toLocaleString()} of {templates.length.toLocaleString()} templates</span><button className="link" onClick={reset}>Clear filters</button></div>
        <div className="venue-results" ref={results}>
          {matches.slice(0, limit).map(({ t }) => <button key={t.id} className="venue-row" aria-pressed={selected?.id === t.id} onClick={() => {
            onChange(t.id)
            dialog.current?.close()
          }}>
            <span><b>{short(t)}</b><small>{t.field} · {t.kind} · {label(t)}</small><span>{t.summary}</span></span>
            <Icon name={selected?.id === t.id ? 'check' : 'arrow'} />
          </button>)}
          {matches.length === 0 && <p className="card-pad">No matching venues. Try a shorter name or clear the filters.</p>}
          {matches.length > limit && <button className="btn show-more" onClick={() => setLimit(limit + 50)}>Show more</button>}
        </div>
      </dialog>
    </div>
  )
}
