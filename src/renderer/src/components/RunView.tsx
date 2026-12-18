import { useEffect, useRef, useState } from 'react'
import { STAGES, useStore, newRunState } from '../store'
import { Page, fmtDuration, useNow } from './ui'

const GLYPH = { pending: '○', running: '◐', done: '●', skipped: '–', failed: '✕' } as const

export default function RunView(): JSX.Element {
  const { state, dispatch } = useStore()
  const run = state.currentRunId ? state.runs[state.currentRunId] ?? newRunState(state.currentRunId) : null
  const [showLog, setShowLog] = useState(false)
  const logRef = useRef<HTMLDivElement>(null)
  const active = !!run && !run.done
  const now = useNow(active)

  useEffect(() => {
    if (showLog) logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [run?.logs.length, showLog])

  if (!run) {
    return <Page title="Run"><p className="muted">No run selected. Pick one from Runs.</p></Page>
  }
  const authIssue = !!run.done && !run.done.ok && /auth|sign.?in|log.?in|login|limit|quota|rate|usage|credit|401|403|429/i.test(run.done.error ?? '')

  return (
    <Page title={run.title} lead={active ? `Running for ${fmtDuration(now - run.startedAt)}` : run.done?.ok ? 'Your paper is ready.' : 'The run stopped.'}>
      {run.done && (
        <div className={'card result ' + (run.done.ok ? 'ok' : 'bad')}>
          {run.done.ok ? (
            <>
              <h3>Finished</h3>
              <div className="actions">
                {run.done.pdfPath && <button className="btn primary" onClick={() => window.api.openPath(run.done!.pdfPath!)}>Open PDF</button>}
                <button className="btn" onClick={() => window.api.openPath(run.done!.runDir)}>Open folder</button>
              </div>
            </>
          ) : (
            <>
              <h3>Run failed</h3>
              <p className="errtext">{run.done.error || 'Unknown error.'}</p>
              {authIssue && (
                <p>
                  This looks like a sign-in or usage-limit problem.{' '}
                  <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>Open Setup</button> to check your account, then try again.
                </p>
              )}
              <div className="actions">
                <button className="btn" onClick={() => window.api.openPath(run.done!.runDir)}>Open folder</button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="run-grid">
        <section className="card">
          <h3>Progress</h3>
          <ol className="timeline">
            {STAGES.map((s) => {
              const st = run.stages[s.id]
              return (
                <li key={s.id} className={'step ' + st.status}>
                  <span className="dot" aria-hidden>{GLYPH[st.status]}</span>
                  <div>
                    <div className="step-name">{s.label}<span className="step-status">{st.status === 'pending' ? '' : st.status}</span></div>
                    <div className="step-detail">{st.detail || s.blurb}</div>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>

        <section className="card">
          <h3>Agents at work{run.agents.length > 0 && <span className="count">{run.agents.length}</span>}</h3>
          {run.agents.length === 0 ? (
            <p className="muted">{active ? 'Waiting for the next step…' : 'No agents running.'}</p>
          ) : (
            <ul className="agents">
              {run.agents.map((a) => (
                <li key={a.key}>
                  <span className="pulse" aria-hidden />
                  <div className="agent-main">
                    <span className="agent-label">{a.label}</span>
                    <span className="agent-meta">{a.role}{a.model ? ` · ${a.model}` : ''}</span>
                  </div>
                  <span className="elapsed">{fmtDuration(now - a.startedAt)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="hint">{run.callsDone} model calls finished</p>
        </section>
      </div>

      <div className="log-head">
        <button className="link" onClick={() => setShowLog((v) => !v)}>{showLog ? 'Hide log' : 'Show log'} ({run.logs.length})</button>
        {active && <button className="btn danger" onClick={() => window.api.cancelRun(run.runId)}>Cancel run</button>}
      </div>
      {showLog && (
        <div className="logbox tall" ref={logRef}>
          {run.logs.map((l, i) => (
            <div key={i} className={'logline ' + l.level}>
              <time>{new Date(l.time).toLocaleTimeString()}</time> {l.message}
            </div>
          ))}
        </div>
      )}
    </Page>
  )
}
