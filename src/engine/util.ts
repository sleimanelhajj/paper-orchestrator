import { promises as fs } from 'fs'
import path from 'path'

export async function readText(p: string): Promise<string> {
  return fs.readFile(p, 'utf8')
}

export async function readTextIfExists(p: string): Promise<string | null> {
  try {
    return await fs.readFile(p, 'utf8')
  } catch {
    return null
  }
}

export async function writeText(p: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(p), { recursive: true })
  await fs.writeFile(p, content, 'utf8')
}

export async function readJSON<T = unknown>(p: string): Promise<T> {
  return JSON.parse(await fs.readFile(p, 'utf8')) as T
}

export async function writeJSON(p: string, value: unknown): Promise<void> {
  await writeText(p, JSON.stringify(value, null, 2))
}

export async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

/** Runs `fn` over `items` with at most `limit` in flight. Keeps result order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return results
}

/** Extracts the body of the first ```lang fenced block, or returns the text unchanged. */
export function stripCodeFence(text: string, lang?: string): string {
  const re = lang ? new RegExp('```' + lang + '\\s*\\n([\\s\\S]*?)```', 'i') : /```[a-zA-Z]*\s*\n([\s\S]*?)```/
  const m = text.match(re)
  return m ? m[1].trim() : text.trim()
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(new Error('aborted'))
    })
  })
}
