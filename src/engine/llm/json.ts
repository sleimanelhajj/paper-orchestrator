import { jsonrepair } from 'jsonrepair'

/** Finds the first balanced {...} or [...] in text (string-aware). Returns null if none starts. */
function findBalanced(text: string, from = 0): { text: string; complete: boolean } | null {
  let start = -1
  for (let i = from; i < text.length; i++) {
    if (text[i] === '{' || text[i] === '[') {
      start = i
      break
    }
  }
  if (start < 0) return null
  let depth = 0
  let inStr = false
  let esc = false
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (inStr) {
      if (esc) esc = false
      else if (c === '\\') esc = true
      else if (c === '"') inStr = false
      continue
    }
    if (c === '"') inStr = true
    else if (c === '{' || c === '[') depth++
    else if (c === '}' || c === ']') {
      depth--
      if (depth === 0) return { text: text.slice(start, i + 1), complete: true }
    }
  }
  return { text: text.slice(start), complete: false }
}

function tryParse(s: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(s) }
  } catch {
    return { ok: false }
  }
}

/**
 * Extracts and parses the first JSON object/array in a model answer. Accepts ``` fences and
 * surrounding prose; falls back to jsonrepair. Throws if nothing parseable is found.
 */
export function extractJSON<T = unknown>(raw: string): T {
  const text = raw.trim()
  const candidates: string[] = []
  const fence = text.match(/```(?:json|JSON)?\s*\n([\s\S]*?)```/)
  if (fence) candidates.push(fence[1].trim())
  const unclosedFence = text.match(/```(?:json|JSON)?\s*\n([\s\S]*)$/)
  if (unclosedFence) candidates.push(unclosedFence[1].trim())
  candidates.push(text)

  for (const c of candidates) {
    const direct = tryParse(c)
    if (direct.ok) return direct.value as T
    const b = findBalanced(c)
    if (!b) continue
    const p = tryParse(b.text)
    if (p.ok) return p.value as T
    try {
      const repaired = tryParse(jsonrepair(b.text))
      if (repaired.ok && typeof repaired.value === 'object' && repaired.value !== null) return repaired.value as T
    } catch {
      /* try next candidate */
    }
  }
  throw new Error('No valid JSON found in model answer: ' + text.slice(0, 200))
}

export const JSON_ONLY_INSTRUCTION =
  '\n\nIMPORTANT: Respond with ONLY valid JSON. No prose before or after it, no commentary, no markdown fences.'
