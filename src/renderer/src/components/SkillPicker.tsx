import { useState } from 'react'
import { useStore } from '../store'
import { Field, Icon } from './ui'

/** Keep a one-run selection until the switch for that particular skill changes. */
export function useSkillSelection() {
  const { state } = useStore()
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  const [previous, setPrevious] = useState(state.skills)
  if (previous !== state.skills) {
    setPrevious(state.skills)
    const keep: Record<string, boolean> = {}
    for (const skill of state.skills) {
      if (skill.id in overrides && previous.find(s => s.id === skill.id)?.enabled === skill.enabled) {
        keep[skill.id] = overrides[skill.id]
      }
    }
    setOverrides(keep)
  }
  const chosen = state.skills.filter(s => overrides[s.id] ?? s.enabled)
  return {
    ids: chosen.map(s => s.id),
    names: chosen.map(s => s.name),
    toggle: (id: string) => setOverrides(v => ({ ...v, [id]: !chosen.some(s => s.id === id) }))
  }
}

export default function SkillPicker({ kind, selection }: {
  kind: 'paper' | 'review'
  selection: ReturnType<typeof useSkillSelection>
}): JSX.Element {
  const { state, dispatch } = useStore()
  return (
    <Field label={'Skills for this ' + kind}>
      <div className="skillrow">
        {state.skills.map(s => {
          const active = selection.ids.includes(s.id)
          return (
            <button key={s.id} type="button" className="chip" aria-pressed={active}
              onClick={() => selection.toggle(s.id)} title={s.description || s.name}>
              {active && <Icon name="check" />}{s.name}
            </button>
          )
        })}
      </div>
      <p className="hint">Choose for this {kind} only. <button type="button" className="link" onClick={() => dispatch({ t: 'screen', screen: 'skills' })}>Manage defaults</button></p>
    </Field>
  )
}
