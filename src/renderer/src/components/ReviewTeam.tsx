import { useState } from 'react'
import { Check, ChevronDown, CircleAlert, CircleDashed, CircleX, LoaderCircle, Minus, Pause, Square, UsersRound, type LucideIcon } from 'lucide-react'
import type { ReviewAgentId, ReviewAgentStatus } from '../../../shared/ipc'
import type { RunState } from '../store'

const assignments: Record<ReviewAgentId, [string, string]> = {
  supervisor: ['Supervisor', 'Plans the work, combines findings and reviews the checked draft.'],
  search: ['Search team', 'Plans complementary searches and screens results.'],
  readers: ['Paper readers', 'Extract relevant passages from the available sources.'],
  methods: ['Methods analyst', 'Compares study design, data and evaluation methods.'],
  evidence: ['Evidence analyst', 'Compares findings and conflicting evidence.'],
  gaps: ['Gap analyst', 'Identifies open questions and limits of the evidence.'],
  writer: ['Writer', 'Synthesizes the evidence into a cited draft.'],
  critic: ['Critic', 'Tests the draft against the original passages.'],
  verification: ['Source verification', 'Matches quotations and checks reference numbers.']
}
const teamOrder = Object.keys(assignments) as ReviewAgentId[]

type Status = ReviewAgentStatus['status'] | 'waiting' | 'paused' | 'stopping' | 'stopped' | 'inactive'
const statuses: Record<Status, [string, LucideIcon]> = {
  running: ['Working', LoaderCircle], waiting: ['Waiting', CircleDashed], done: ['Done', Check],
  skipped: ['Skipped', Minus], fallback: ['Fallback', CircleAlert], failed: ['Failed', CircleX],
  paused: ['Paused', Pause], stopping: ['Stopping', Square], stopped: ['Stopped', Square], inactive: ['No update', Minus]
}

function currentStatus(run: RunState, status?: ReviewAgentStatus['status']): Status {
  if (!status) return run.done || run.stopping ? 'inactive' : 'waiting'
  if (status === 'failed' && (run.stopping || /^Run cancelled/i.test(run.done?.error || ''))) return 'stopped'
  if (status !== 'running') return status
  if (run.done) return run.done.ok ? 'inactive' : 'stopped'
  if (run.stopping) return 'stopping'
  if (run.paused) return 'paused'
  return status
}

function activity(run: RunState): string {
  if (run.done) return run.done.ok ? 'Review complete' : 'Review stopped'
  if (run.stopping) return 'Stopping…'
  const active = run.agents.length
  const calls = active === 1 ? '1 active call' : active + ' calls in parallel'
  if (run.paused) return active ? 'Paused · ' + calls : 'Paused'
  return active ? calls : 'Between model calls'
}

export default function ReviewTeam({ run }: { run: RunState }): JSX.Element {
  const [expanded, showDetails] = useState(false)
  const [openError, setOpenError] = useState(false)
  const openLog = async () => {
    if (!run.done?.ok) return
    setOpenError(false)
    const dir = run.done.runDir
    const slash = dir.includes('\\') ? '\\' : '/'
    try { await window.api.openPath(dir.replace(/[\\/]+$/, '') + slash + 'review-team.json') }
    catch { setOpenError(true) }
  }

  return <section className="card review-team" aria-label="Review team">
    <header className="card-head">
      <h3><UsersRound size={17} aria-hidden />Review team</h3>
      <span className="num" role="status">{activity(run)}</span>
      {run.done?.ok && <button className="link" onClick={() => void openLog()}>Open team log</button>}
      <button className="link" aria-expanded={expanded} onClick={() => showDetails(!expanded)}>
        {expanded ? 'Hide details' : 'Show details'}<ChevronDown size={14} aria-hidden />
      </button>
    </header>
    <ul>
      {teamOrder.map(id => {
        const member = run.team?.[id]
        const status = currentStatus(run, member?.status)
        const [label, Mark] = statuses[status]
        const [name, description] = assignments[id]
        const detail = member?.detail || (status === 'fallback' ? 'The review continued without this contribution.' :
          status === 'failed' ? 'This task could not finish. See the run log for details.' : description)
        return <li key={id} data-status={status} title={detail}>
          <div><Mark size={15} aria-hidden /><b>{name}</b><span>{label}</span></div>
          {(expanded || status === 'fallback' || status === 'failed') && <p>{detail}</p>}
        </li>
      })}
    </ul>
    {openError && <p role="alert" className="alert">Could not open the team log. Choose Open folder and look for review-team.json.</p>}
  </section>
}
