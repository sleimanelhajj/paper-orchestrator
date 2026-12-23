import { RunTitle } from './EditableTitle'
import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import type { Counter } from '../../../shared/research'
import './runtime.css'
import { REVIEW_STAGES, STAGES, useStore, newRunState, type StageState } from '../store'
import ReviewCollection, { activeCollection } from './ReviewCollection'
import ReviewTeam from './ReviewTeam'
import { CheckMark, Icon, Page, QueryMark, SkipMark, StrikeMark, WorkingDots, clock, fmtDuration, roleColor, useNow } from './ui'

/** "22 of 31 searches", "2/3 figures", "round 2/3" -> 0.71 */
function fraction(detail?: string): number | null {
  const m = detail?.match(/(\d+)\s*(?:\/|of)\s*(\d+)/i)
  if (!m) return null
  const [a, b] = [Number(m[1]), Number(m[2])]
  return b > 0 ? Math.min(1, a / b) : null
}

/** A change counts as seen once it has been on screen, in a focused window, for this long. */
const SEEN_MS = 4000

/** True while the app window is focused and not minimized; since when. */
function useVisibleSince(): number | null {
  const now = (): number | null => (document.hidden || !document.hasFocus() ? null : Date.now())
  const [since, setSince] = useState<number | null>(now)
  useEffect(() => {
    const update = (): void => setSince((prev) => (document.hidden || !document.hasFocus() ? null : prev ?? Date.now()))
    window.addEventListener('focus', update)
    window.addEventListener('blur', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.removeEventListener('focus', update)
      window.removeEventListener('blur', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return since
}

/** Engine call labels -> plain words. Unknown labels are shown as they are. */
export function plainLabel(label: string): string {
  const rules: [RegExp, string][] = [
    [/^outline$/, 'Planning the outline'],
    [/^plot (\S+): plan$/, 'Planning figure $1'],
    [/^plot (\S+): style$/, 'Choosing a style for $1'],
    [/^plot (\S+): (?:code|regen \d+)$/, 'Writing plot code for $1'],
    [/^plot (\S+): fix (\d+)$/, 'Fixing plot code for $1, try $2'],
    [/^plot (\S+): critic (\d+)$/, 'Reviewing figure $1, round $2'],
    [/^plot (\S+): caption$/, 'Captioning $1'],
    [/^literature: plan queries$/, 'Planning literature searches'],
    [/^literature: follow-up queries$/, 'Finding gaps in the first search'],
    [/^literature: filter results$/, 'Choosing papers from search results'],
    [/^literature: pick paper$/, 'Picking a paper to cite'],
    [/^literature: write intro & related work$/, 'Writing the introduction and related work'],
    [/^extract title$/, 'Cleaning up a citation title'],
    [/^section writing$/, 'Writing the sections'],
    [/^meta-review v(\d+)$/, 'Summing up the reviews of revision $1'],
    [/^review v(\d+) \((\d+)\/(\d+)\)$/, 'Reviewing revision $1, reviewer $2 of $3'],
    [/^meta-review (.+)$/, 'Summing up the reviews of the $1 draft'],
    [/^review (.+) \((\d+)\/(\d+)\)$/, 'Reviewing the $1 draft, reviewer $2 of $3'],
    [/^refinement round (\d+)$/, 'Revising the paper, round $1'],
    [/^formatting review$/, 'Checking the formatting'],
    [/^formatting fix$/, 'Fixing the formatting'],
    [/^fix LaTeX errors/, 'Fixing LaTeX errors']
  ]
  for (const [re, out] of rules) if (re.test(label)) return label.replace(re, out)
  return label.charAt(0).toUpperCase() + label.slice(1)
}

const metrics: [Counter, string][] = [
  ['searches', 'Searches'], ['screened', 'Screened'], ['downloaded', 'Downloaded'],
  ['analyzed', 'Analyzed'], ['reused', 'Reused'], ['excluded', 'Excluded']
]

function Margin({ st, now, paused, progress }: { st: StageState; now: number; paused: boolean; progress?: number }): JSX.Element {
  switch (st.status) {
    case 'done':
      return (
        <div className="gmark">
          {st.took !== undefined && <span>{clock(st.took)}</span>}
          <span className="mk"><CheckMark /></span>
        </div>
      )
    case 'running': {
      if (paused) return <div className="gmark"><span>paused</span><Pause size={15} aria-hidden /></div>
      const f = progress ?? fraction(st.detail)
      return (
        <div className="gmark">
          {f === null && st.since ? <span>{clock(now - st.since)}</span> : null}
          <span className={'hair' + (f === null ? ' indet' : '')}><i style={f === null ? undefined : { width: `${Math.round(f * 100)}%` }} /></span>
          <span className="mk"><WorkingDots /></span>
        </div>
      )
    }
    case 'failed':
      return <div className="gmark"><span>stopped here</span><span className="mk"><StrikeMark /></span></div>
    case 'skipped':
      return <div className="gmark"><span>skipped</span><span className="mk"><SkipMark /></span></div>
    default:
      return <div className="gmark"><span>waiting</span><span className="mk" /></div>
  }
}

export default function RunView(): JSX.Element {
  const { state, dispatch } = useStore()
  const run = state.currentRunId ? state.runs[state.currentRunId] ?? newRunState(state.currentRunId) : null
  const [showLog, setShowLog] = useState(false)
  const [pauseError, setPauseError] = useState('')
  const logRef = useRef<HTMLDivElement>(null)
  const active = !!run && !run.done
  const paused = active && !!run?.paused && !run.stopping
  const now = useNow(true, 1000)
  const visibleSince = useVisibleSince()
  const seenUpTo = run ? state.seen[run.runId] ?? 0 : 0

  // a changed line stays marked until it has been on screen in a focused window for SEEN_MS
  useEffect(() => {
    if (!run || visibleSince === null) return
    let latest = 0
    for (const { changedAt: at } of Object.values(run.stages)) {
      if (at && at > seenUpTo && now - Math.max(at, visibleSince) >= SEEN_MS) latest = Math.max(latest, at)
    }
    if (latest) dispatch({ t: 'ack', runId: run.runId, at: latest })
  }, [now, visibleSince, run, seenUpTo, dispatch])

  useEffect(() => {
    if (showLog) logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [run?.logs.length, showLog])

  if (!run) {
    return (
      <Page title="Run">
        <div className="card empty">
          <h3>No run selected</h3>
          <p>Pick a paper from Runs, or start a new one.</p>
          <button className="btn primary" onClick={() => dispatch({ t: 'screen', screen: 'new' })}><Icon name="plus" />New paper</button>
        </div>
      </Page>
    )
  }

  const err = run.done && !run.done.ok ? run.done.error ?? '' : ''
  const cancelled = /^Run cancelled/i.test(err)
  const modelIssue = /can't use the model|model .*not supported/i.test(err)
  const authIssue = !!err && !cancelled && !modelIssue && /not signed in|sign.?in|log.?in|login|usage limit|quota|rate.?limit|credit|401|403|429/i.test(err)
  const review = run.meta?.kind === 'review' || !!run.done?.reviewPath
  const provider = run.meta?.provider === 'chatgpt' ? 'ChatGPT' : run.meta?.provider === 'claude' ? 'Claude' : ''
  const collection = activeCollection(run)
  const stages = review ? REVIEW_STAGES : STAGES
  const live = stages.filter((s) => run.stages[s.id].status === 'running')
  const doneCount = stages.filter((s) => ['done', 'skipped'].includes(run.stages[s.id].status)).length

  const isFresh = (st: StageState): boolean => !!st.changedAt && st.changedAt > seenUpTo

  const stop = async (): Promise<void> => {
    if (!window.confirm('Stop this run? Completed files will stay in the run folder.')) return
    dispatch({ t: 'stopping', runId: run.runId })
    await window.api.cancelRun(run.runId)
  }

  const lead = active ? (
    run.stopping ? (
      <span>Stopping… waiting for the current model calls to end.</span>
    ) : paused ? (
      <span role="status"><b>Paused.</b> Current operations can finish. {review ? 'After a restart, open Runs to resume a saved review.' : 'Keep the app open to resume this run.'}</span>
    ) : (
      <>
        <span>
          {live.length > 0 ? (
            <><b>{live.map((s) => s.label).join(' and ')}</b>{live.length === 1 && run.stages[live[0].id].detail ? ` · ${run.stages[live[0].id].detail}` : ''}</>
          ) : (
            'Preparing the next step'
          )}
        </span>
        <span className="num">Running {fmtDuration(now - run.startedAt)}</span>
        {run.meta && <span>{[run.meta.template, provider].filter(Boolean).join(' · ')}</span>}
      </>
    )
  ) : run.done?.ok ? (
    <span>Your {review ? 'literature review' : 'paper'} is ready.</span>
  ) : cancelled ? (
    <span>You stopped this run.</span>
  ) : (
    <span>The run stopped before it finished.</span>
  )

  return (
    <Page
      title={<RunTitle id={run.runId} value={run.title}/>}
      lead={lead}
      actions={
        active && (
          <>
            <button className={paused ? 'btn primary' : 'btn'} disabled={run.stopping} onClick={() => {
              setPauseError('')
              void window.api.pauseRun(run.runId, !paused).catch(() => setPauseError('Could not change the run state. Try again.'))
            }}>
              {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button className="btn stop" disabled={run.stopping} onClick={() => void stop()}>
              <span className="sq" aria-hidden />
              {run.stopping ? 'Stopping…' : 'Stop run'}
            </button>
          </>
        )
      }
    >
      {active && pauseError && <p className="alert" role="alert">{pauseError}</p>}
      <section className="card run-activity" aria-label="Research activity">
        <dl className="research-counters">
          {metrics.map(([key, label]) => (
            <div key={key}><dt>{label}</dt><dd>{(run.metrics?.[key] ?? 0).toLocaleString()}</dd></div>
          ))}
        </dl>
        {collection && <ReviewCollection run={run} />}
      </section>
      {run.done && (
        <section className={'card result ' + (run.done.ok ? 'ok' : 'bad')}>
          <span className="mk">{run.done.ok ? <CheckMark /> : <StrikeMark />}</span>
          <div>
            {run.done.ok ? (
              <>
                <h3>Finished</h3>
                <p>{review ? 'Open the report to check citations and passages. Edit the draft in Word or Markdown.' : 'The PDF, LaTeX source and evidence.txt are in the run folder. Check every claim, number and citation before you submit.'}</p>
                <div className="actions">
                  {run.done.reviewPath && <button className="btn primary" onClick={() => window.api.openPath(run.done!.reviewPath!)}><Icon name="review" />Open review</button>}
                  {run.done.wordPath && <button className="btn" onClick={() => window.api.openPath(run.done!.wordPath!)}>Open Word draft</button>}
                  {run.done.pdfPath && <button className="btn primary" onClick={() => window.api.openPath(run.done!.pdfPath!)}><Icon name="pdf" />Open PDF</button>}
                  <button className="btn" onClick={() => window.api.openPath(run.done!.runDir)}><Icon name="folder" />Open folder</button>
                </div>
              </>
            ) : (
              <>
                <h3>{cancelled ? 'Run stopped' : 'Run failed'}</h3>
                <p className="errtext">{err || 'Unknown error.'}</p>
                {modelIssue && (
                  <p>The chosen model isn't available to your account. <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'settings' })}>Open Settings</button> to pick another, then try again.</p>
                )}
                {authIssue && (
                  <p>This looks like a sign-in or usage-limit problem. <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>Open Setup</button> to check your account, then try again.</p>
                )}
                <div className="actions">
                  {review && <button className="btn" onClick={() => dispatch({ t: 'screen', screen: 'runs' })}><Icon name="runs" />View runs</button>}
                  <button className="btn" onClick={() => window.api.openPath(run.done!.runDir)}><Icon name="folder" />Open folder</button>
                  <button className="btn ghost" onClick={() => dispatch({ t: 'screen', screen: review ? 'review' : 'new' })}><Icon name="plus" />{review ? 'New review' : 'New paper'}</button>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {review && (active || run.team) && <ReviewTeam run={run} key={run.runId} />}
      <div className="run-grid">
        <section className="card" aria-label="Progress">
          <div className="galley-head">
            <span>Workflow</span>
            <span className="num">{doneCount} of {stages.length} stages complete</span>
          </div>
          <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {stages.map((s, i) => {
              const st = run.stages[s.id]
              const count = s.id === 'retrieval' ? collection?.retrieved : s.id === 'reading' ? collection?.completed : undefined
              const total = s.id === 'reading' && collection?.closing ? collection.retrieved : collection?.total
              const progress = count !== undefined && total ? Math.min(1, count / total) : undefined
              const detail = st.detail || (st.status === 'running' && progress !== undefined
                ? `${count} of ${total} ${s.id === 'retrieval' ? 'checked' : 'processed'}` : s.blurb)
              return (
                <li key={s.id} className={'gline ' + st.status + (isFresh(st) ? ' fresh' : '')}>
                  <span className="gno">{i + 1}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="gname">{s.label}</div>
                    <div className="gdetail" title={detail}>{detail}</div>
                  </div>
                  <Margin st={st} now={now} paused={paused} progress={progress} />
                </li>
              )
            })}
          </ol>
        </section>

        <div className="side-stack">
          <section className="card" aria-label="Agents at work">
            <div className="card-head">
              <h3>Agents at work</h3>
              <span className="num">{paused ? 'paused' : run.agents.length > 0 ? `${run.agents.length} now` : active ? 'between steps' : 'none'}</span>
            </div>
            {run.agents.length === 0 ? (
              <p className="queries muted" style={{ padding: '14px 18px', fontSize: 13 }}>
                {paused ? 'Waiting for you to resume.' : active ? 'Between model calls.' : 'No agents running.'}
              </p>
            ) : (
              <div className="queries">
                {run.agents.map((a) => (
                  <div className="q" key={a.key} style={{ ['--c' as string]: roleColor(a.role) }}>
                    <QueryMark role={a.role} />
                    <div style={{ minWidth: 0 }}>
                      <b title={plainLabel(a.label)}>{plainLabel(a.label)}</b>
                      <small>{a.role}{a.model ? <span> · {a.model}</span> : null}</small>
                    </div>
                    <time>{clock(now - a.startedAt)}</time>
                  </div>
                ))}
              </div>
            )}
            <div className="calls num">{run.callsDone} model calls finished{provider ? ` on your ${provider} plan` : ''}</div>
          </section>

          {run.meta && (
            <section className="card" aria-label="Run details">
              <div className="card-head"><h3>{review ? 'This review' : 'This paper'}</h3></div>
              <dl className="facts">
                <dt>{review ? 'Scope' : 'Template'}</dt><dd>{run.meta.template}</dd>
                {provider && <><dt>Provider</dt><dd>{provider}</dd></>}
                {run.meta.skills && <><dt>Skills</dt><dd>
                  {run.meta.skills.length ? (
                    <span className="skillrow">{run.meta.skills.map((n, i) => <span key={i} className="chip static" aria-pressed="true">{n}</span>)}</span>
                  ) : 'None'}
                </dd></>}
                <dt>Saves to</dt><dd>{run.meta.outputDir}</dd>
              </dl>
            </section>
          )}
        </div>
      </div>

      <div className="logbar">
        <button className="link" onClick={() => setShowLog((v) => !v)}>{showLog ? 'Hide log' : 'Show log'} ({run.logs.length})</button>
      </div>
      {showLog && (
        <div className="card logbox" ref={logRef}>
          {run.logs.length === 0 && <div className="logline">Nothing logged yet.</div>}
          {run.logs.map((l, i) => (
            <div key={i} className={'logline ' + l.level}>
              <time>{new Date(l.time).toLocaleTimeString()}</time>
              {l.message}
            </div>
          ))}
        </div>
      )}
    </Page>
  )
}
