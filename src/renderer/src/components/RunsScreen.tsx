import { useEffect, useState } from 'react'
import type { RunSummary } from '../../../shared/ipc'
import { useStore } from '../store'
import { Page } from './ui'

const LABEL: Record<RunSummary['status'], string> = { running: 'Running', done: 'Done', failed: 'Failed', cancelled: 'Cancelled' }

export default function RunsScreen(): JSX.Element {
  const { state, dispatch } = useStore()
  const [runs, setRuns] = useState<RunSummary[] | null>(null)
  const liveKey = Object.values(state.runs).map((r) => r.runId + (r.done ? 'd' : 'r')).join(',')

  useEffect(() => {
    void window.api.listRuns().then((r) => setRuns([...r].sort((a, b) => b.startedAt - a.startedAt)))
  }, [liveKey])

  return (
    <Page title="Runs" lead="Every paper you have started, newest first.">
      {runs && runs.length === 0 && (
        <div className="card empty">
          <p>No papers yet.</p>
          <button className="btn primary" onClick={() => dispatch({ t: 'screen', screen: 'new' })}>Start a paper</button>
        </div>
      )}
      <ul className="runlist">
        {(runs ?? []).map((r) => {
          const live = state.runs[r.runId]
          const status = live ? (live.done ? (live.done.ok ? 'done' : r.status === 'cancelled' ? 'cancelled' : 'failed') : 'running') : r.status
          const pdf = r.pdfPath ?? live?.done?.pdfPath
          return (
            <li key={r.runId} className="card run-item">
              <div className="run-info">
                <h3>{r.title}</h3>
                <span className="muted">{new Date(r.startedAt).toLocaleString()}</span>
              </div>
              <span className={'badge ' + status}>{LABEL[status as RunSummary['status']]}</span>
              <div className="actions">
                {status === 'running' && <button className="btn primary" onClick={() => dispatch({ t: 'screen', screen: 'run', runId: r.runId })}>View</button>}
                {status === 'running' && (
                  <button
                    className="btn stop"
                    disabled={!!live?.stopping}
                    onClick={() => {
                      if (!window.confirm('Stop this run? Work done so far stays in the run folder, but the paper will not be finished.')) return
                      dispatch({ t: 'stopping', runId: r.runId })
                      void window.api.cancelRun(r.runId)
                    }}
                  >
                    {live?.stopping ? 'Stopping…' : 'Stop'}
                  </button>
                )}
                {live && status !== 'running' && <button className="btn" onClick={() => dispatch({ t: 'screen', screen: 'run', runId: r.runId })}>Details</button>}
                {pdf && <button className="btn" onClick={() => window.api.openPath(pdf)}>Open PDF</button>}
                <button className="btn ghost" onClick={() => window.api.openPath(r.runDir)}>Open folder</button>
              </div>
            </li>
          )
        })}
      </ul>
    </Page>
  )
}
