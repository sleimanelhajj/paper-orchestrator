import type { CollectionProgress } from '../../../shared/research'
import { errorMessage } from '../research'
import { useStore, type RunState } from '../store'
import { useNow } from './ui'

/** A collection estimate never covers synthesis or verification. Drop expired estimates. */
function timeLeft(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  if (seconds <= 10) return 'About 10 s'
  if (seconds < 60) return 'About ' + Math.ceil(seconds / 5) * 5 + ' s'
  return 'About ' + Math.round(seconds / 60) + ' min'
}

function Estimate({ at }: { at: number }): JSX.Element | null {
  const now = useNow(true)
  const eta = timeLeft((at - now) / 1000)
  return eta ? <span className="num"> · {eta} left for retrieval and reading</span> : null
}

export function activeCollection(run: RunState): CollectionProgress | undefined {
  if (run.meta?.kind !== 'review' || run.done || run.stopping || run.stages.writing.status !== 'pending' ||
    run.stages.verification.status !== 'pending' || run.stages.finalize.status !== 'pending') return
  return run.collection
}

export default function ReviewCollection({ run }: { run: RunState }): JSX.Element | null {
  const { dispatch } = useStore()
  const collection = activeCollection(run)
  if (!collection) return null
  const { usable, completed, total } = collection
  const closing = collection.closing || run.continueRequested
  const showEta = !run.paused && !closing && completed < total
  const proceed = async (): Promise<void> => {
    if (closing || !usable) return
    dispatch({ t: 'continueReview', runId: run.runId })
    try {
      await window.api.continueReview(run.runId)
    } catch (e) {
      dispatch({ t: 'continueReview', runId: run.runId, error: errorMessage(e) || 'Could not continue. Try again.' })
    }
  }
  return (
    <section className="review-collection" aria-label="Review collection">
      <div>
        <b className="num">{usable} {usable === 1 ? 'paper' : 'papers'} ready for synthesis</b>
        {showEta && run.collectionEtaAt && <Estimate at={run.collectionEtaAt} />}
        <p role="status">
          {collection.closing ? 'Downloads stopped. The researcher will finish reading before synthesis.' :
            run.continueRequested ? 'Stopping downloads…' :
            !usable ? 'You can continue once the first paper is ready.' :
              (run.paused ? 'Continuing resumes this review and stops downloads.' : 'Continuing stops downloads.') +
                ' The researcher will finish reading papers already collected.'}
        </p>
      </div>
      {usable > 0 && <button className="btn sm" disabled={closing} onClick={() => void proceed()}>
        {closing ? 'Continuing…' : 'Continue with collected papers'}
      </button>}
      {run.continueError && !closing && <p className="alert" role="alert">{run.continueError}</p>}
    </section>
  )
}
