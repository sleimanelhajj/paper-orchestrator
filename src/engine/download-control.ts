// Budgets include redirects and advertised PDF links. A stalled socket also
// has a much shorter idle timeout, so large, progressing transfers get longer.
export const ATTEMPT_MS = 30_000
export const PAPER_MS = 60_000

/** Race non-cancellable work (notably DNS) too. A late result must never
 * authorize a request, save a file or trigger another attempt. */
export async function within<T>(parent: AbortSignal, ms: number, task: (signal: AbortSignal) => Promise<T>): Promise<T> {
  parent.throwIfAborted()
  const clock = new AbortController()
  const timer = setTimeout(() => clock.abort(new DOMException('Timed out', 'TimeoutError')), ms)
  const signal = AbortSignal.any([parent, clock.signal])
  try {
    return await abortable(signal, () => task(signal))
  } finally {
    clearTimeout(timer)
  }
}

async function abortable<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T> {
  let abort: () => void
  const stopped = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try {
    return await Promise.race([stopped, task()])
  } finally {
    signal.removeEventListener('abort', abort!)
  }
}

/** FIFO slots. Check the signal again on admission so expired work never starts. */
export class Slots {
  private waiting: (() => void)[] = []
  constructor(private free: number) {}

  async run<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T> {
    if (this.free) this.free--
    else await new Promise<void>(resolve => this.waiting.push(resolve))
    try {
      signal.throwIfAborted()
      return await task()
    } finally {
      const next = this.waiting.shift()
      if (next) next()
      else this.free++
    }
  }
}

/** Scoped to one run. Limit each actual host, including redirect targets.
 * A missing article, bad PDF, or a DOI mismatch says nothing about other papers. */
export class DownloadHosts {
  private hosts = new Map<string, { slots: Slots; failures: number; retryAt: number }>()

  async run<T>(host: string, signal: AbortSignal, task: () => Promise<T>): Promise<T> {
    const state = this.hosts.get(host) ?? { slots: new Slots(2), failures: 0, retryAt: 0 }
    this.hosts.set(host, state)
    return state.slots.run(signal, async () => {
      if (state.retryAt > Date.now()) throw new Error('Host cooling down')
      try {
        const result = await abortable(signal, task)
        state.failures = 0
        return result
      } catch (e) {
        const error = (signal.aborted ? signal.reason : e) as NodeJS.ErrnoException & { retryAfter?: string }
        const status = error?.message?.match(/^HTTP (\d+)$/)?.[1]
        const busy = status === '429' || (status === '503' && !!error.retryAfter)
        const transient = error?.name === 'TimeoutError' || error?.message === 'Timed out' ||
          /^(401|403|408|5\d\d)$/.test(status ?? '') ||
          /^(ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH)$/.test(error?.code ?? '')
        if (busy || (transient && ++state.failures >= 2)) {
          const after = error.retryAfter
          const wait = Number(after) * 1000 || Date.parse(after ?? '') - Date.now() || 0
          state.retryAt = Math.max(state.retryAt, Date.now() + Math.max(30_000, wait))
          state.failures = 0
        }
        throw e
      }
    })
  }
}
