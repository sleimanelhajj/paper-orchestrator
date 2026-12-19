import { throwIfCancelled } from './types'
import type { Counter, Metrics } from '../shared/research'

/** In-flight operations may finish. All workers wait on the same gate at their next boundary. */
export class RunProgress {
  readonly metrics: Metrics = {}
  private gate?: Promise<void>
  private release?: () => void

  constructor(private readonly signal: AbortSignal, private readonly changed: (metrics: Metrics, paused: boolean) => void) {
    signal.addEventListener('abort', () => this.setPaused(false), { once: true })
  }

  setPaused(paused: boolean): void {
    if (paused === !!this.gate || (paused && this.signal.aborted)) return
    if (paused) {
      this.gate = new Promise<void>(resolve => { this.release = resolve })
    } else {
      this.gate = undefined
      this.release?.()
      this.release = undefined
    }
    this.changed({ ...this.metrics }, paused)
  }

  checkpoint = async (): Promise<void> => {
    while (this.gate) await this.gate
    throwIfCancelled(this.signal)
  }

  count = (metric: Counter, n = 1): void => {
    if (this.signal.aborted || !Number.isSafeInteger(n) || n <= 0) return
    this.metrics[metric] = (this.metrics[metric] ?? 0) + n
    this.changed({ ...this.metrics }, !!this.gate)
  }
}
