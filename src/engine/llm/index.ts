import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { sleep } from '../util'
import type { LLMClient, LLMRequest, ProviderId, Role } from '../types'
import type { RoleModels } from '../../shared/ipc'
import { callClaude, type CliCall } from './claude'
import { callCodex } from './codex'
import { resolveCodexModel, type CodexTier } from './codex-models'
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
  checkpoint?(): Promise<void>
  provider: ProviderId
  models: RoleModels
  signal: AbortSignal
  workDir: string
  /** Start every text-only review assignment in an empty private working directory. */
  isolateRequests?: boolean
  maxParallel?: number
  cliPaths?: { claude?: string | null; codex?: string | null }
  onCall?: (e: LLMCallEvent) => void
  /** One-off notes for the run log, e.g. a model swapped for one this account offers. */
  onNotice?: (message: string) => void
}

/** ChatGPT: how hard each role thinks, and which model tier stands in when its model isn't offered. */
const CODEX_EFFORT: Record<Role, string> = { planner: 'high', critic: 'high', writer: 'medium', researcher: 'medium', plotter: 'medium', fast: 'low' }
const CODEX_TIER: Record<Role, CodexTier> = { planner: 'strong', critic: 'strong', writer: 'standard', researcher: 'standard', plotter: 'standard', fast: 'fast' }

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
    const effort = opts.provider === 'chatgpt' ? CODEX_EFFORT[req.role] : undefined
    const scratch = opts.isolateRequests ? await fs.mkdtemp(join(tmpdir(), 'po-agent-')) : undefined
    try {
      const call: CliCall = { cliPath, model, effort, workDir: scratch ?? opts.workDir, signal: opts.signal, timeoutMs: retryConfig.timeoutMs }
      return await (opts.provider === 'claude' ? callClaude(req, call) : callCodex(req, call))
    } finally {
      if (scratch) await fs.rm(scratch, { recursive:true, force:true, maxRetries:2 }).catch(()=>{})
    }
  }

  // ChatGPT: check each role's model against what this account offers (see codex-models.ts). Resolved once per run.
  const codexModels = new Map<Role, Promise<string>>()
  async function modelFor(role: Role): Promise<string> {
    const configured = (opts.models[role] ?? '').trim()
    if (opts.provider !== 'chatgpt') return configured
    if (!codexModels.has(role)) {
      const swap = (from: string, to: string): void => opts.onNotice?.(`ChatGPT model "${from}" isn't available on this account; using "${to}" for ${role} tasks.`)
      codexModels.set(role, resolveCodexModel(configured, undefined, CODEX_TIER[role], swap).catch(() => configured))
    }
    return codexModels.get(role)!
  }

  async function complete(req: LLMRequest): Promise<string> {
    const label = req.label ?? req.role
    const model = await modelFor(req.role)
    await sem.acquire()
    try {
      await opts.checkpoint?.()
      if (opts.signal.aborted) throw new Error('aborted')
      const t0 = Date.now()
      const info = { label, role: req.role, model: model || 'default' }
      opts.onCall?.({ ...info, phase: 'start' })
      let result: string
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            result = await once(req, model)
            break
          } catch (error) {
            if (!(error instanceof TransientError)) throw error
            if (attempt >= retryConfig.retries) throw new Error('Provider is temporarily unavailable: ' + error.message)
            await sleep(retryConfig.baseMs * Math.pow(2, attempt), opts.signal)
            await opts.checkpoint?.()
            if (opts.signal.aborted) throw new Error('aborted')
          }
        }
      } catch (error) {
        opts.onCall?.({ ...info, phase: 'end', ms: Date.now() - t0, error: (error as Error)?.message || 'cancelled' })
        throw error
      }
      // A provider can finish while paused. Report its completion immediately,
      // then wait before exposing the result or starting any queued work.
      opts.onCall?.({ ...info, phase: 'end', ms: Date.now() - t0 })
      await opts.checkpoint?.()
      return result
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
