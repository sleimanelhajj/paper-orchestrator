import { useEffect, useState } from 'react'
import { UsersRound } from 'lucide-react'
import { useStore } from '../store'
import { useProjectField } from '../project-draft'
import { useResearch } from '../research'
import './runtime.css'
import { Field, Icon, Page, PathLine, ProviderPicker } from './ui'
import SkillPicker, { useSkillSelection } from './SkillPicker'
import SourceControls from './SourceControls'
import { available, chooseProvider } from '../../../shared/providers'
import { formats, suggestedFormat, type ReviewFormat } from '../../../shared/review-format'
import type { ProviderId, ReviewOptions, ReviewSources } from '../../../shared/ipc'

export default function ReviewScreen(): JSX.Element {
  const { state, dispatch } = useStore()
  const { project } = useResearch()
  const selection = useSkillSelection()
  const [topic, setTopic] = useProjectField('review.topic', '')
  const [format, setFormat] = useProjectField<ReviewFormat | undefined>('review.format', undefined)
  const [depth, setDepth] = useProjectField<3|5|7>('review.depth',5)
  const reviewFormat = format ?? suggestedFormat(topic)
  useEffect(() => {
    if (state.thesisRequest?.target !== 'review') return
    if (state.thesisRequest.projectId === project.id) {
      setFormat('thesis')
      const title=state.thesisRequest.thesisTitle
      if(!topic.trim() && title && title!==project.name) setTopic(title)
    }
    dispatch({ t: 'fromThesis' })
  }, [state.thesisRequest, dispatch, project.id, setFormat])
  const [previous, setPrevious] = useState('')
  const [thorough, setThorough] = useProjectField('review.thorough', true)
  const [deep, setDeep] = useProjectField('review.deep', false)
  const [fullTextOnly, setFullTextOnly] = useProjectField('review.fullTextOnly', false)
  const [contextDir, setContextDir] = useProjectField('review.contextDir', '')
  const [sources, setSources] = useProjectField<ReviewSources>('review.sources', { downloadPdfs: true })
  const [start, setStart] = useProjectField('review.start', '')
  const [cutoff, setCutoff] = useProjectField('review.cutoff', () => {
    const d = new Date()
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
  })
  const [size, setSize] = useProjectField<ReviewOptions['maxSources']>('review.size', 20)
  const [provider, setProvider] = useProjectField<ProviderId | undefined>('review.provider', undefined)
  const choice = chooseProvider(state.tools, provider ?? state.settings?.provider)
  const [dir, setDir] = useProjectField('review.dir', '')
  const outputDir = dir || state.settings?.outputDir || ''
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = Object.values(state.runs).some(run => !run.done)
  useEffect(() => {
    if (state.screen !== 'review' || active) return
    let live = true
    setPrevious('')
    void window.api.lastReviewPrompt(project.id).then(q => { if (live) setPrevious(q) }).catch(() => {})
    return () => { live = false }
  }, [state.screen, active, project.id])
  const connected = available(state.tools, choice)
  const invalidDate = !/^\d{4}-\d{2}$/.test(cutoff) || (!!start && (!/^[1-9]\d{3}$/.test(start) || +start > +cutoff.slice(0, 4)))
  const localOnly = !!sources.localOnly || (sources.localPdfs?.length ?? 0) >= size
  const hasLocal = !!(sources.localPdfs?.length || sources.pdfFolders?.length || sources.libraryScope)
  const valid = connected && (!localOnly || hasLocal) && !!topic.trim() && (localOnly || !invalidDate) && !!outputDir && !busy && !active
  const submit = async (): Promise<void> => {
    if (!valid) return
    setBusy(true)
    setError('')
    try {
      const runId = await window.api.startRun({ kind: 'review', skillIds: selection.ids, topic: topic.trim(), contextDir: contextDir.trim().replace(/^"|"$/g, ''), ...sources, localOnly,
        projectId: project.id, downloadPdfs: localOnly || sources.downloadPdfs, thorough: localOnly || thorough, deep: deep && !localOnly, fullTextOnly: (localOnly || !!sources.downloadPdfs) && fullTextOnly, researchCutoff: localOnly ? new Date().toISOString().slice(0, 7) : cutoff,
        reviewFormat, thesisSections:reviewFormat==='thesis'?depth:undefined, fromYear: !localOnly && start ? Number(start) : undefined, maxSources: size, provider: choice, outputDir })
      dispatch({ t: 'runStarted', runId, title: topic.trim().replace(/\s+/g, ' ').slice(0, 140), meta: { kind: 'review', provider: choice, projectId: project.id,
        template: formats[reviewFormat].title + ' · ' + (localOnly ? 'Local PDFs' : deep ? 'Deep research' : thorough ? 'Thorough' : 'Quick') + ' · Up to ' + size + ' sources', skills: selection.names, outputDir } })
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Page title="Literature review" lead="Write a review from published research, your own PDFs or both.">
      <div className="np">
        <section className="card" aria-label="Review scope">
          <Field label="Write as" htmlFor="review-format" hint={formats[reviewFormat].hint}>
            <select className="input" id="review-format" value={reviewFormat} onChange={e => setFormat(e.target.value as ReviewFormat)}>
              {Object.entries(formats).map(([id, f]) => <option key={id} value={id}>{f.title}</option>)}
            </select>
          </Field>
          <Field label="Review prompt" htmlFor="rq">
            <textarea className="input" id="rq" rows={6} aria-describedby="prompt-length" placeholder="What would you like to investigate? Include your question, what to focus on and anything to exclude." value={topic} onChange={e => setTopic(e.target.value)} />
            <div className="prompt-length">
              <span id="prompt-length" className="hint">{topic.length.toLocaleString()} characters{topic.length > 3500 ? ' · Provider context limits apply' : ''}</span>
              {project.memory && !topic.includes(project.memory) && <button className="link" onClick={() => setTopic(t => [t, project.memory].filter(Boolean).join('\n\n'))}>Add project notes</button>}
              {!topic && previous && <button className="link" onClick={() => setTopic(previous)}>Use last prompt</button>}
            </div>
          </Field>
          {reviewFormat==='thesis' && <Field label="Chapter depth" htmlFor="thesis-depth"
            hint="Each section gets a separate draft and evidence check. More sections use more AI time. Thin evidence may produce a shorter review.">
            <select id="thesis-depth" className="input" value={depth} onChange={e=>setDepth(Number(e.target.value) as 3|5|7)}>
              <option value="3">Focused · 3 sections</option><option value="5">Standard · 5 sections</option>
              <option value="7">Extended · 7 sections</option>
            </select>
          </Field>}
          <Field label="Context folder (optional)" htmlFor="context-dir" hint={contextDir
            ? 'Your provider receives excerpts from up to 30 files. Keep sensitive files out. Use Add PDFs for papers you want cited.'
            : 'Use notes, data, Word files or PDFs as background for the review.'}>
            <div className="folder-input">
              <input id="context-dir" className="input" value={contextDir} title={contextDir} onChange={e => setContextDir(e.target.value)} placeholder="Paste a folder path" />
              <button type="button" className="btn" onClick={async () => { const p = await window.api.pickFolder('Choose review context'); if (p) setContextDir(p) }}><Icon name="folder" />Browse</button>
              {contextDir && <button type="button" className="link" onClick={() => setContextDir('')}>Clear</button>}
            </div>
          </Field>
          {!localOnly && <div className="grid2">
            <Field label="Start year (optional)" htmlFor="from"><input className="input" inputMode="numeric" id="from" placeholder="Any year" value={start} maxLength={4} onChange={e => setStart(e.target.value)} /></Field>
            <Field label="Through month" htmlFor="cutoff"><input className="input" id="cutoff" type="month" value={cutoff} onChange={e => setCutoff(e.target.value)} /></Field>
          </div>}
          {!localOnly && invalidDate && <p role="alert" className="alert">Choose a cutoff month and enter a valid start year on or before it.</p>}
          <SkillPicker kind="review" selection={selection} />
          <Field label="Maximum sources" htmlFor="size" hint="You can screen more PDFs than you include in the draft.">
            <select id="size" className="input" value={size} onChange={e => setSize(Number(e.target.value) as ReviewOptions['maxSources'])}>
              <option value="10">10 sources</option><option value="20">20 sources</option><option value="40">40 sources</option>
            </select>
          </Field>
        </section>
        <section className="card" aria-label="Review settings">
          <Field label="Research with">
            <ProviderPicker value={choice} onChange={setProvider} />
            {state.tools && !connected && <p className="hint">Connect your provider in <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>Setup</button>.</p>}
          </Field>
          <section className="review-team-intro" aria-label="About the review team">
            <h3><UsersRound size={16} aria-hidden />Review team</h3>
            <p>A supervisor coordinates independent specialists in methods, evidence and research gaps. A writer drafts the review and a critic checks it against the sources.</p>
            <p>{state.settings?.concurrency === 1 ? 'AI calls run one at a time.' : state.settings ?
              'Up to ' + state.settings.concurrency + ' AI calls can run in parallel.' : 'Independent tasks can run in parallel.'}{' '}
              <button type="button" className="link" onClick={() => dispatch({ t: 'screen', screen: 'settings' })}>Agents at once in Settings</button>
            </p>
          </section>
          {localOnly ? <p className="hint">Web search is off. The team will review the local papers you selected.</p> :
            <div className="review-depth">
              <label className="option-line"><input type="checkbox" checked={thorough} onChange={e => {
                setThorough(e.target.checked)
                if (!e.target.checked) setDeep(false)
              }} />Thorough review</label>
              <p className="hint option-detail">{thorough ? 'Search more terms and screen more records. Include OpenAlex to check recent work and follow citations.' :
                'Search fewer terms. The team still reviews the evidence and checks the draft.'}</p>
              <label className="option-line"><input type="checkbox" checked={deep} onChange={e => {
                setDeep(e.target.checked)
                if (e.target.checked) setThorough(true)
              }} />Deep research</label>
              <p className="hint option-detail">Adds up to four follow-up queries for gaps in the first search. Includes Thorough review and uses more of your plan.</p>
            </div>}
          <SourceControls value={sources} onChange={setSources} limit={size} />
          {(localOnly || sources.downloadPdfs) && <div>
            <label className="option-line"><input type="checkbox" checked={fullTextOnly} onChange={e => setFullTextOnly(e.target.checked)} />Require full text for every source</label>
            <p className="hint option-detail">{fullTextOnly ? 'Excludes partial texts and abstracts, including incomplete attachments. This can reduce coverage.' : localOnly ? 'Include papers with some unreadable pages.' : 'Keep relevant abstracts when full text is unavailable.'}</p>
          </div>}
          <Field label="Save review to">
            <PathLine path={outputDir} empty="Choose a destination" pickLabel="Change…" onPick={async () => { const p = await window.api.pickFolder('Save literature reviews to'); if (p) setDir(p) }} />
          </Field>
          <div className="review-note"><h3>What you’ll get</h3>
            <p>{reviewFormat === 'review' ? 'Word and Markdown drafts' : 'Word, Markdown and LaTeX drafts'}, a BibTeX bibliography and a linked report. Expand a paragraph in the report to check its source passages.</p>
          </div>
        </section>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="np-foot">
        <button className="btn primary big" disabled={!valid} onClick={() => void submit()}><Icon name="review" />{busy ? 'Starting…' : 'Start review'}</button>
        <span className="muted">{active ? 'A run is already in progress.' : !connected ? (state.tools ? 'Connect an AI provider in Setup.' : 'Checking connection…') : 'Uses your ' + (choice === 'claude' ? 'Claude' : 'ChatGPT') + ' plan. You can stop at any time.'}</span>
      </div>
    </Page>
  )
}
