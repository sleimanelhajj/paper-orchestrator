import { useEffect, useState } from 'react'
import type { RunSummary } from '../../../shared/ipc'
import { DEFAULT_PROJECT } from '../../../shared/research'
import { useResearch } from '../research'
import { useStore } from '../store'
import { CheckMark, Icon, Page, SkipMark, StrikeMark, WorkingDots } from './ui'

const LABEL: Record<RunSummary['status'], string> = { running: 'Running', done: 'Done', failed: 'Failed', cancelled: 'Stopped' }

export default function RunsScreen(): JSX.Element {
  const { state, dispatch } = useStore()
  const { project } = useResearch()
  const [runs, setRuns] = useState<RunSummary[] | null>(null)
  const liveKey = Object.values(state.runs).map((r) => r.runId + (r.done ? 'd' : 'r')).join(',')

  useEffect(() => {
    void window.api.listRuns().then((r) => setRuns(r.filter(item => (item.projectId ?? DEFAULT_PROJECT) === project.id).sort((a, b) => b.startedAt - a.startedAt)))
  }, [liveKey, project.id])

  const stop = (runId: string): void => {
    if (!window.confirm('Stop this run? Completed files will stay in the run folder.')) return
    dispatch({ t: 'stopping', runId })
    void window.api.cancelRun(runId)
  }

  return (
    <Page
      title="Runs"
      lead={'Papers and literature reviews in ' + project.name + ', newest first.'}
      actions={<button className="btn primary" onClick={() => dispatch({ t: 'screen', screen: 'new' })}><Icon name="plus" />New paper</button>}
    >
      {runs === null && <section className="card card-pad muted">Loading…</section>}
      {runs && runs.length === 0 && (
        <section className="card empty">
          <h3>No runs yet</h3>
          <p>Start a paper from your notes or a literature review from a question.</p>
          <button className="btn primary" onClick={() => dispatch({ t: 'screen', screen: 'new' })}><Icon name="plus" />Start a paper</button>
        </section>
      )}
      {runs && runs.length > 0 && (
        <section className="card runlist" aria-label="Runs">
          {runs.map((r) => {
            const live = state.runs[r.runId]
            const status: RunSummary['status'] = live ? (live.done ? (live.done.ok ? 'done' : /^Run cancelled/i.test(live.done.error ?? '') ? 'cancelled' : 'failed') : 'running') : r.status
            const review = r.reviewPath ?? live?.done?.reviewPath
            const pdf = r.pdfPath ?? live?.done?.pdfPath
            const open = (): void => dispatch({ t: 'screen', screen: 'run', runId: r.runId })
            return (
              <div key={r.runId} className="row">
                <div style={{ minWidth: 0 }}>
                  <div className="t" title={r.title}>{r.title}</div>
                  <div className="d">{r.kind === 'review' ? 'Literature review' : 'Paper'} · {new Date(r.startedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</div>
                </div>
                <span className={'status ' + status}>
                  <span className="mk" aria-hidden>
                    {status === 'running' ? <WorkingDots label="Running" /> : status === 'done' ? <CheckMark /> : status === 'failed' ? <StrikeMark /> : <SkipMark />}
                  </span>
                  {LABEL[status]}
                </span>
                <div className="acts">
                  {status === 'running' && <button className="btn sm" onClick={open}>View</button>}
                  {live && status !== 'running' && <button className="btn sm ghost" onClick={open}>Details</button>}
                  {review && <button className="btn sm primary" onClick={() => window.api.openPath(review)}><Icon name="review" />Open review</button>}
                  {pdf && <button className="btn sm primary" onClick={() => window.api.openPath(pdf)}><Icon name="pdf" />Open PDF</button>}
                  {status === 'running' && (
                    <button className="btn sm stop" disabled={!!live?.stopping} onClick={() => stop(r.runId)} style={{ marginRight: 8 }}>
                      <span className="sq" aria-hidden />
                      {live?.stopping ? 'Stopping…' : 'Stop'}
                    </button>
                  )}
                  <button className="btn sm ghost" onClick={() => window.api.openPath(r.runDir)} aria-label="Open folder" title="Open folder"><Icon name="folder" /></button>
                </div>
              </div>
            )
          })}
        </section>
      )}
    </Page>
  )
}
