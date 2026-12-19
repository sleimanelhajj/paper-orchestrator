import { throwIfCancelled } from './types'
import type { CollectionProgress, Counter, Metrics } from '../shared/research'

/** All workers wait on the same pause gate. Ending collection is independent of cancellation. */
export class RunProgress {
  readonly metrics: Metrics = {}
  private gate?: Promise<void>
  private release?: () => void
  private readonly stopCollection = new AbortController()
  readonly continueWithCollected = this.stopCollection.signal
  private current?: CollectionProgress
  private sample?: { at: number; completed: number }
  private pausedAt?: number

  constructor(private readonly signal: AbortSignal,
    private readonly changed: (metrics: Metrics, paused: boolean, collection?: CollectionProgress) => void) {
    signal.addEventListener('abort', () => this.setPaused(false), { once: true })
  }

  private notify(): void {
    if (!this.current) return this.changed({ ...this.metrics }, !!this.gate)
    const state = { ...this.current }
    const sample = this.sample
    const remaining = state.total - state.completed
    if (sample && !state.closing && !this.gate && remaining > 0) {
      const finished = state.completed - sample.completed
      const elapsed = Date.now() - sample.at
      // Ignore restored readings, pauses and fast initial cache hits.
      if (finished >= 3 && elapsed >= 5000) state.etaSeconds = Math.ceil((elapsed / 1000) * remaining / finished)
    }
    this.changed({ ...this.metrics }, !!this.gate, state)
  }

  collection = (state: CollectionProgress): void => {
    if (this.signal.aborted) return
    this.current = { ...state, closing: this.continueWithCollected.aborted || state.closing }
    if (!this.sample || state.completed < this.sample.completed) {
      this.sample = { at: this.pausedAt ?? Date.now(), completed: state.completed }
    }
    this.notify()
  }

  continueReview(): void {
    if (this.signal.aborted || !this.current?.usable || this.current.closing || this.continueWithCollected.aborted)
      throw new Error('Continue is available while collecting sources after at least one is ready.')
    this.current.closing = true
    this.stopCollection.abort()
    if (this.gate) this.setPaused(false)
    else this.notify()
  }

  finishCollection(): void {
    if (!this.current) return
    this.current = undefined
    this.notify()
  }

  setPaused(paused: boolean): void {
    if (paused === !!this.gate || (paused && this.signal.aborted)) return
    if (paused) {
      this.pausedAt = Date.now()
      this.gate = new Promise<void>(resolve => { this.release = resolve })
    } else {
      if (this.pausedAt != null && this.sample) this.sample.at += Date.now() - this.pausedAt
      this.pausedAt = undefined
      this.gate = undefined
      this.release?.()
      this.release = undefined
    }
    this.notify()
  }

  checkpoint = async (): Promise<void> => {
    while (this.gate) await this.gate
    throwIfCancelled(this.signal)
  }

  count = (metric: Counter, n = 1): void => {
    if (this.signal.aborted || !Number.isSafeInteger(n) || n <= 0) return
    this.metrics[metric] = (this.metrics[metric] ?? 0) + n
    this.notify()
  }
}
