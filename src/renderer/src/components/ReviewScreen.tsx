import { useState } from 'react'
import { useStore } from '../store'
import { Field, Icon, Page, PathLine, ProviderPicker } from './ui'
import type { ProviderId, ReviewOptions } from '../../../shared/ipc'

export default function ReviewScreen(): JSX.Element {
  const { state, dispatch } = useStore()
  const [topic, setTopic] = useState('')
  const [focus, setFocus] = useState('')
  const [start, setStart] = useState('')
  const [cutoff, setCutoff] = useState(() => {
    const d = new Date()
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
  })
  const [size, setSize] = useState<ReviewOptions['maxSources']>(20)
  const [provider, setProvider] = useState<ProviderId>()
  const choice = provider ?? state.settings?.provider ?? 'claude'
  const [dir, setDir] = useState('')
  const outputDir = dir || state.settings?.outputDir || ''
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = Object.values(state.runs).some(run => !run.done)
  const connected = state.tools?.some(t => t.id === (choice === 'claude' ? 'claude' : 'codex') && t.state === 'ok')
  const invalidDate = !/^\d{4}-\d{2}$/.test(cutoff) || (!!start && (!/^[1-9]\d{3}$/.test(start) || +start > +cutoff.slice(0, 4)))
  const valid = !!topic.trim() && !invalidDate && !!outputDir && !busy && !active
  const submit = async (): Promise<void> => {
    if (!valid) return
    setBusy(true)
    setError('')
    try {
      const runId = await window.api.startRun({ kind: 'review', topic: topic.trim(), focus, researchCutoff: cutoff,
        fromYear: start ? Number(start) : undefined, maxSources: size, provider: choice, outputDir })
      dispatch({ t: 'runStarted', runId, title: topic.trim(), meta: { kind: 'review', provider: choice,
        template: 'Up to ' + size + ' sources · ' + (start ? start + ' to ' : 'through ') + cutoff, skills: [], outputDir } })
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Page title="Literature review" lead="Explore a question using published abstracts. Only the researcher runs. You can start without files or LaTeX.">
      <div className="np">
        <section className="card" aria-label="Review scope">
          <Field label="Research question or topic" htmlFor="rq">
            <textarea className="input" id="rq" rows={3} maxLength={500} placeholder="How well do protein language models generalize to unseen drug targets?" value={topic} onChange={e => setTopic(e.target.value)} />
          </Field>
          <Field label="Focus and exclusions (optional)" htmlFor="focus">
            <textarea className="input" id="focus" rows={3} maxLength={3000} placeholder="Compare evaluation strategies and limitations. Exclude random splits." value={focus} onChange={e => setFocus(e.target.value)} />
          </Field>
          <div className="grid2">
            <Field label="Start year (optional)" htmlFor="from"><input className="input" inputMode="numeric" id="from" placeholder="Any year" value={start} maxLength={4} onChange={e => setStart(e.target.value)} /></Field>
            <Field label="Through month" htmlFor="cutoff"><input className="input" id="cutoff" type="month" value={cutoff} onChange={e => setCutoff(e.target.value)} /></Field>
          </div>
          {invalidDate && <p role="alert" className="alert">Choose a cutoff month and enter a valid start year on or before it.</p>}
          <Field label="Maximum sources" htmlFor="size" hint="Only relevant papers with dates and abstracts are included.">
            <select id="size" className="input" value={size} onChange={e => setSize(Number(e.target.value) as ReviewOptions['maxSources'])}>
              <option value="10">10 sources · Quick scan</option><option value="20">20 sources · Standard</option><option value="40">40 sources · Extended</option>
            </select>
          </Field>
        </section>
        <section className="card" aria-label="Review settings">
          <Field label="Research with">
            <ProviderPicker value={choice} onChange={setProvider} />
            {state.tools && !connected && <p className="hint">Connect your provider in <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>Setup</button>.</p>}
          </Field>
          <Field label="Save review to">
            <PathLine path={outputDir} empty="Choose a destination" pickLabel="Change…" onPick={async () => { const p = await window.api.pickFolder('Save literature reviews to'); if (p) setDir(p) }} />
          </Field>
          <div className="review-note"><h3>What you’ll get</h3>
            <p>A narrative review with linked citations, editable Markdown, a BibTeX library and the search record.</p>
            <p>Searches use Semantic Scholar with OpenAlex as a fallback. Check the full articles before relying on a finding.</p>
          </div>
        </section>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="np-foot">
        <button className="btn primary big" disabled={!valid} onClick={() => void submit()}><Icon name="review" />{busy ? 'Starting…' : 'Start review'}</button>
        <span className="muted">{active ? 'A run is already in progress.' : 'Uses your ' + (choice === 'claude' ? 'Claude' : 'ChatGPT') + ' plan. You can stop at any time.'}</span>
      </div>
    </Page>
  )
}
