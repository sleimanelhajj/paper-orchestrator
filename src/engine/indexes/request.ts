import { RateLimiter } from '../scholar'

const limits: Record<string, number> = {
  'export.arxiv.org': 3100,
  'eutils.ncbi.nlm.nih.gov': 380,
  'api.crossref.org': 1050,
  'api.dblp.org': 1100,
  'api.openalex.org': 300,
  'api.openreview.net': 600,
  'api2.openreview.net': 600
}
const maxSize = 6 * 1024 * 1024
const queues = new Map<string, { limiter: RateLimiter; tail: Promise<void>; retry: number }>()

// All callers build the origin and path from constants. No credentials or redirects.
// Serialize requests to each index across simultaneous tasks, while other indexes continue.
export async function getText(url: string, signal: AbortSignal): Promise<string> {
  const dest = new URL(url)
  if (dest.protocol !== 'https:' || dest.username || dest.password) throw new Error('Invalid search service')
  const host = dest.hostname
  const queue = queues.get(host) ?? { limiter: new RateLimiter(limits[host] ?? 450), tail: Promise.resolve(), retry: 0 }
  queues.set(host, queue)
  const result = queue.tail.then(async () => {
    signal.throwIfAborted()
    if (queue.retry > Date.now()) throw new Error('Service cooling down after an earlier failure')
    await queue.limiter.schedule(signal)
    signal.throwIfAborted()
    try {
      const response = await fetch(url, {
        redirect: 'error', credentials: 'omit',
        headers: { 'User-Agent': 'PaperOrchestrator/0.6.0 (https://github.com/sleimanelhajj/paper-orchestrator)' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)])
      })
      if (!response.ok || Number(response.headers.get('content-length')) > maxSize) {
        if (response.status === 429 || response.status >= 500) {
          const after = response.headers.get('retry-after')
          const wait = Number(after) * 1000 || Date.parse(after || '') - Date.now() || 30000
          queue.retry = Date.now() + Math.max(10000, wait)
        }
        await response.body?.cancel()
        throw new Error(response.ok ? 'Search response too large' : 'HTTP ' + response.status)
      }
      const reader = response.body?.getReader()
      if (!reader) throw new Error('Empty search response')
      const chunks: Uint8Array[] = []
      let length = 0
      for (;;) {
        const {done, value} = await reader.read()
        if (done) break
        length += value.byteLength
        if (length > maxSize) {
          await reader.cancel()
          throw new Error('Search response too large')
        }
        chunks.push(value)
      }
      return Buffer.concat(chunks).toString('utf8')
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof TypeError || (error as Error).name === 'TimeoutError') queue.retry = Date.now() + 20000
      throw error
    }
  })
  queue.tail = result.then(() => undefined, () => undefined)
  return result
}

export async function getJson(url: string, signal: AbortSignal): Promise<any> {
  return JSON.parse(await getText(url, signal))
}
