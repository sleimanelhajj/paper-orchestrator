import { useRef, useState } from 'react'
import { Pencil } from 'lucide-react'
import { errorMessage } from '../research'
import { useStore } from '../store'
import './editable-title.css'

export function EditableTitle({ value, label, save, limit = 220 }: {
  value: string; label: string; save(value: string): Promise<void>; limit?: number
}) {
  const [draft, edit] = useState<string>()
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  async function submit() {
    if (lock.current || draft === undefined) return
    const next = draft.replace(/\s+/g, ' ').trim()
    if (!next) { warn('Enter a title or press Esc to cancel.'); return }
    if (next === value) { edit(undefined); return }
    lock.current = true
    setBusy(true)
    try { await save(next); edit(undefined); warn('') }
    catch (e) { warn(errorMessage(e)) }
    finally { lock.current = false; setBusy(false) }
  }
  return draft === undefined ?
    <button type="button" className="edit-name" title={value + ' · Click to rename'} aria-label={'Rename ' + label + ' ' + value}
      onClick={() => { lock.current = false; edit(value) }}><span>{value}</span><Pencil size={13}/></button> :
    <span className="edit-field"><input autoFocus aria-label={'Edit ' + label + ' title'} className="input" value={draft} maxLength={limit}
      onFocus={e => e.currentTarget.select()} onChange={e => { edit(e.target.value); warn('') }} readOnly={busy}
      onBlur={() => void submit()} onKeyDown={e => {
        e.stopPropagation()
        if (busy || e.nativeEvent.isComposing) return
        if (e.key === 'Enter') { e.preventDefault(); void submit() }
        if (e.key === 'Escape') { lock.current = true; edit(undefined); warn('') }
      }}/>
      {error && <small role="alert">{error}</small>}</span>
}

export function RunTitle({ id, value }: { id: string; value: string }) {
  const { state, dispatch } = useStore()
  return <EditableTitle label="run" value={state.runTitles?.[id] ?? value} save={async next => {
    const title = await window.api.renameRun(id, next)
    dispatch({ t: 'runTitle', id, title })
  }}/>
}
