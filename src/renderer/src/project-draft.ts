import { useLayoutEffect, useState } from 'react'
import { useResearch } from './research'

// A project change remounts each form. Keep draft fields in memory only for this window.
const fields = new Map<string, unknown>()
export function useProjectField<T>(name: string, initial: T | (() => T)) {
  const { project } = useResearch()
  const key = project.id + '/' + name
  const [value, setValue] = useState<T>(() => {
    if (fields.has(key)) return fields.get(key) as T
    return typeof initial === 'function' ? (initial as () => T)() : initial
  })
  useLayoutEffect(() => { fields.set(key, value) }, [key, value])
  return [value, setValue] as const
}
