import { useState } from 'react'
import { useStore } from '../store'
import { Field, Icon, Page, PathLine, ProviderPicker } from './ui'
import SourceControls from './SourceControls'
import type { ProviderId, ReviewOptions, SourceOptions } from '../../../shared/ipc'

export default function ReviewScreen(): JSX.Element {
  const { state, dispatch } = useStore()
  const [topic, setTopic] = useState('')
  const [contextDir, setContextDir] = useState('')
  const [sources, setSources] = useState<SourceOptions>({ downloadPdfs: true })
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
  const valid = (sources.localPdfs?.length ?? 0) <= size && !!topic.trim() && !invalidDate && !!outputDir && !busy && !active
  const submit = async (): Promise<void> => {
    if (!valid) return
    setBusy(true)
    setError('')
    try {
      const runId = await window.api.startRun({ kind: 'review', topic: topic.trim(), contextDir: contextDir.trim().replace(/^"|"$/g, ''), ...sources, researchCutoff: cutoff,
        fromYear: start ? Number(start) : undefined, maxSources: size, provider: choice, outputDir })
      dispatch({ t: 'runStarted', runId, title: topic.trim().replace(/\s+/g, ' ').slice(0, 140), meta: { kind: 'review', provider: choice,
        template: 'Up to ' + size + ' sources · ' + (start ? start + ' to ' : 'through ') + cutoff, skills: [], outputDir } })
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Page title="Literature review" lead="Ask a question and compare research findings. The researcher will link each claim to its sources.">
      <div className="np">
        <section className="card" aria-label="Review scope">
          <Field label="Review prompt" htmlFor="rq">
            <textarea className="input" id="rq" rows={5} maxLength={3500} placeholder="What would you like to investigate? Include your question, what to focus on and anything to exclude." value={topic} onChange={e => setTopic(e.target.value)} />
          </Field>
          <Field label="Context folder (optional)" htmlFor="context-dir" hint={contextDir
            ? 'Your provider receives excerpts from up to 30 files. Keep sensitive files out. Use Add PDFs for papers you want cited.'
            : 'Use notes, data, Word files or PDFs as background for the review.'}>
            <div className="folder-input">
              <input id="context-dir" className="input" value={contextDir} title={contextDir} onChange={e => setContextDir(e.target.value)} placeholder="Paste a folder path" />
              <button type="button" className="btn" onClick={async () => { const p = await window.api.pickFolder('Choose review context'); if (p) setContextDir(p) }}><Icon name="folder" />Browse</button>
              {contextDir && <button type="button" className="link" onClick={() => setContextDir('')}>Clear</button>}
            </div>
          </Field>
          <div className="grid2">
            <Field label="Start year (optional)" htmlFor="from"><input className="input" inputMode="numeric" id="from" placeholder="Any year" value={start} maxLength={4} onChange={e => setStart(e.target.value)} /></Field>
            <Field label="Through month" htmlFor="cutoff"><input className="input" id="cutoff" type="month" value={cutoff} onChange={e => setCutoff(e.target.value)} /></Field>
          </div>
          {invalidDate && <p role="alert" className="alert">Choose a cutoff month and enter a valid start year on or before it.</p>}
          <Field label="Maximum sources" htmlFor="size" hint="The limit includes any PDFs you attach. Dates apply to web results.">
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
          <SourceControls value={sources} onChange={setSources} limit={size} />
          <Field label="Save review to">
            <PathLine path={outputDir} empty="Choose a destination" pickLabel="Change…" onPick={async () => { const p = await window.api.pickFolder('Save literature reviews to'); if (p) setDir(p) }} />
          </Field>
          <div className="review-note"><h3>What you’ll get</h3>
            <p>A linked review, editable Markdown, BibTeX and the search record. Each source shows how much text was available.</p>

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
