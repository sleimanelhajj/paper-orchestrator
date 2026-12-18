import { sleep } from '../util'
import type { LLMClient, LLMRequest, ProviderId, Role } from '../types'
import type { RoleModels } from '../../shared/ipc'
import { callClaude, type CliCall } from './claude'
import { callCodex } from './codex'
import { resolveCodexModel } from './codex-models'
import { ProviderAuthError, ProviderLimitError, ProviderModelError, TransientError } from './errors'
import { extractJSON, JSON_ONLY_INSTRUCTION } from './json'

export { ProviderAuthError, ProviderLimitError, ProviderModelError }

export interface LLMCallEvent {
  label: string
  role: Role
  model: string
  phase: 'start' | 'end'
  ms?: number
  error?: string
}

export interface CreateLLMOptions {
  provider: ProviderId
  models: RoleModels
  signal: AbortSignal
  workDir: string
  maxParallel?: number
  cliPaths?: { claude?: string | null; codex?: string | null }
  onCall?: (e: LLMCallEvent) => void
}

/** Backoff for transient errors; tests shrink this. */
export const retryConfig = { baseMs: 3000, retries: 2, timeoutMs: 15 * 60 * 1000 }

class Semaphore {
  private active = 0
  private queue: Array<() => void> = []
  constructor(private max: number) {}
  async acquire(): Promise<void> {
    if (this.active < this.max) {
      this.active++
      return
    }
    await new Promise<void>((r) => this.queue.push(r))
  }
  release(): void {
    const next = this.queue.shift()
    if (next) next()
    else this.active--
  }
}

export function createLLMClient(opts: CreateLLMOptions): LLMClient {
  const sem = new Semaphore(Math.max(1, opts.maxParallel ?? 3))
  const cliName = opts.provider === 'claude' ? 'claude' : 'codex'

  async function once(req: LLMRequest, model: string): Promise<string> {
    const cliPath = opts.cliPaths?.[cliName] || cliName
    const call: CliCall = { cliPath, model, workDir: opts.workDir, signal: opts.signal, timeoutMs: retryConfig.timeoutMs }
    return opts.provider === 'claude' ? callClaude(req, call) : callCodex(req, call)
  }

  // ChatGPT: an empty model means "Codex default", which can be stale (see codex-models.ts). Resolve once per run.
  let codexDefault: Promise<string> | null = null
  async function modelFor(role: Role): Promise<string> {
    const configured = (opts.models[role] ?? '').trim()
    if (opts.provider !== 'chatgpt' || configured) return configured
    codexDefault ??= resolveCodexModel('').catch(() => '')
    return codexDefault
  }

  async function complete(req: LLMRequest): Promise<string> {
    const label = req.label ?? req.role
    const model = await modelFor(req.role)
    await sem.acquire()
    const t0 = Date.now()
    let ended = false
    opts.onCall?.({ label, role: req.role, model: model || 'default', phase: 'start' })
    try {
      let lastErr: unknown
      for (let attempt = 0; attempt <= retryConfig.retries; attempt++) {
        if (opts.signal.aborted) throw new Error('aborted')
        try {
          const out = await once(req, model)
          ended = true
          opts.onCall?.({ label, role: req.role, model: model || 'default', phase: 'end', ms: Date.now() - t0 })
          return out
        } catch (e) {
          lastErr = e
          if (!(e instanceof TransientError) || attempt === retryConfig.retries) break
          await sleep(retryConfig.baseMs * Math.pow(2, attempt), opts.signal)
        }
      }
      const err = lastErr instanceof TransientError ? new Error(`Provider is temporarily unavailable: ${lastErr.message}`) : (lastErr as Error)
      ended = true
      opts.onCall?.({ label, role: req.role, model: model || 'default', phase: 'end', ms: Date.now() - t0, error: err.message })
      throw err
    } catch (e) {
      // aborted before/while waiting (error event not yet emitted for these)
      if (!ended) {
        opts.onCall?.({ label, role: req.role, model: model || 'default', phase: 'end', ms: Date.now() - t0, error: 'cancelled' })
      }
      throw e
    } finally {
      sem.release()
    }
  }

  async function completeJSON<T = unknown>(req: LLMRequest): Promise<T> {
    const jsonReq: LLMRequest = { ...req, prompt: req.prompt + JSON_ONLY_INSTRUCTION }
    let lastErr: unknown
    for (let i = 0; i < 3; i++) {
      const text = await complete(jsonReq)
      try {
        return extractJSON<T>(text)
      } catch (e) {
        lastErr = e
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('Model did not return valid JSON')
  }

  return { complete, completeJSON }
}
