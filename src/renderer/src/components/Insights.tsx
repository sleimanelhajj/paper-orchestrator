import { available, chooseProvider } from '../../../shared/providers'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { inProgress, newTab, type AnalysisTab } from '../analysis-sessions'
import { ArrowUpRight, BookOpen, CheckCheck, Copy, FileSearch, History, Lightbulb, LoaderCircle, MessageSquareText, Search, Send, Square, Table2, TextQuote } from 'lucide-react'
import type { Article, Claim, Insight, Passage, ResearchMode, ResearchResult } from '../../../shared/research'
import type { RunSummary } from '../../../shared/ipc'
import { openReader } from '../reader-link'
import { useResearch } from '../research'
import { EditableTitle } from './EditableTitle'
import { useStore } from '../store'
import { Page } from './ui'
import { documentPath } from './library-model'
import './insights.css'

const tools = {
  chat: {
    title: 'Ask papers', icon: MessageSquareText, action: 'Ask papers',
    lead: 'Ask follow-up questions about the same selection. Open a quote to check the source.',
    label: 'Your question', hint: 'What do these papers agree on, and where do their findings differ?',
    suggestions: ['Compare the main findings.', 'Which assumptions affect the results?', 'What evidence conflicts?']
  },
  matrix: {
    title: 'Evidence matrix', icon: Table2, action: 'Build matrix',
    lead: 'Compare methods, datasets, findings and limitations side by side.',
    label: 'Comparison focus (optional)', hint: 'Compare the study designs, data and outcomes.',
    suggestions: ['Compare evaluation methods.', 'Compare datasets and sample sizes.', 'Focus on study limitations.']
  },
  gaps: {
    title: 'Gap finder', icon: Lightbulb, action: 'Find gaps',
    lead: 'Compare study limitations and conflicting findings. Each question includes a proposed test and source quotes.',
    label: 'Research focus (optional)', hint: 'Which questions are unresolved, and what evidence would help answer them?',
    suggestions: ['Find conflicting results.', 'Identify untested assumptions.', 'Which settings are underrepresented?']
  },
  verify: {
    title: 'Citation check', icon: FileSearch, action: 'Check claim',
    lead: 'Choose a claim from a review or enter your own. Inspect the original passages before asking AI.',
    label: 'Claim to check', hint: 'Enter a claim and choose the papers cited in support of it.',
    suggestions: []
  }
}
const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const date = (time: number): string => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const paperCount = (n: number): string => n + (n === 1 ? ' paper' : ' papers')

function Quote({ source, paper }: { source: Passage; paper?: Article }): JSX.Element {
  const [error, setError] = useState(false)
  const file = documentPath(paper?.file)
  const page = /^Page (\d+)$/i.exec(source.location)?.[1]
  return <div className="ri-quote">
    <div><strong>{source.location}</strong> <span>{paper?.title ?? 'Source unavailable'}</span></div>
    <blockquote>{source.text}</blockquote>
    {paper && file?.toLowerCase().endsWith('.pdf') && page &&
      <button className="link" onClick={() => openReader(paper.id, Number(page))}>Open page {page} in reader <BookOpen size={13} /></button>}
    {file && <button className="link" onClick={() => void window.api.openPath(file).catch(() => setError(true))}>
      {file.toLowerCase().endsWith('.pdf') ? 'Open PDF' : 'Open article text'} <ArrowUpRight size={13} />
    </button>}
    {error && <p role="alert">Could not open this copy. Check the file in Library.</p>}
  </div>
}

function GapCoverage({ result }: { result: ResearchResult }): JSX.Element {
  const counts = result.gapCoverage
  const cited = new Set(result.items.flatMap(i => i.sources.map(s => s.articleId))).size
  return <div className="ri-gap-coverage">
    <strong>Quoted {cited} of {paperCount(result.scope.length)} selected</strong>
    {counts && <span>{counts.readable} readable · {counts.abstractOnly} abstract only · {result.scope.length - counts.readable} unavailable</span>}
    <p>These questions reflect only the selected excerpts. Check the wider literature before claiming novelty.
      {!!counts?.abstractOnly && ' Abstracts can omit methods and limitations. Check the full texts.'}</p>
  </div>
}

function GapPlan({ item }: { item: Insight }): JSX.Element {
  const distinct = new Set(item.sources.map(s => s.articleId)).size
  return <>
    <p className="ri-source-name">{item.kind && <strong>{item.kind} · </strong>}{paperCount(distinct)} quoted
      {item.sources.some(s => s.location === 'Abstract') && ' · Includes abstract evidence'}</p>
    {item.question ? <dl className="ri-gap-plan">
      <dt>Existing evidence</dt><dd>{item.covered}</dd>
      <dt>Uncertainty</dt><dd>{item.answer}</dd>
      <dt>Research question</dt><dd>{item.question}</dd>
      <dt>Proposed test</dt><dd>{item.test}</dd>
    </dl> : <p>{item.answer}</p>}
  </>
}

function Results({ result, articles }: { result: ResearchResult; articles: Article[] }): JSX.Element {
  const { workspace, update } = useResearch()
  const display = workspace.results.find(r=>r.id===result.id)?.displayTitle
  const [copied, setCopied] = useState('')
  const verified = result.mode === 'verify'
  const matrix = result.mode === 'matrix'
  const byId = new Map(articles.map(a => [a.id, a]))
  const bySource = new Map(result.items.map(item => [item.sources[0]?.articleId, item]))
  const missing = matrix || verified ? result.scope.filter(id => !bySource.has(id)) : []
  const copyTable = async (): Promise<void> => {
    const rows = [['Paper', 'Method', 'Dataset or sample', 'Finding', 'Limitation', 'Evidence'], ...result.items.map(i =>
      [i.title, i.method, i.dataset, i.answer, i.limitation, i.sources.map(s => s.location + ' · ' + s.text).join(' / ')])]
    try {
      await navigator.clipboard.writeText(rows.map(row => row.map(cell =>
        (cell ?? '').replace(/\s+/g, ' ').trim().replace(/^[=+\-@]/, value => "'" + value)).join('\t')).join('\n'))
      setCopied('Copied')
    } catch { setCopied('Copy failed') }
  }
  const quotes = (i: Insight) => <details className="ri-proof" open={verified || undefined}>
    <summary><TextQuote size={15} />{i.sources.length === 1 ? 'View source quote' : 'View ' + i.sources.length + ' source quotes'}</summary>
    {i.sources.map((s, j) => <Quote key={j} source={s} paper={byId.get(s.articleId)} />)}
  </details>

  return <section className="ri-result card">
    <header><div><span>{date(result.createdAt)} · {paperCount(result.scope.length)}</span>
      <h3><EditableTitle value={display ?? result.prompt} label="analysis"
        save={value=>update({type:'analysisTitle',id:result.id,projectId:result.projectId,value})}/></h3>
      {(display || result.prompt.length>90) && <details><summary>Original prompt</summary><p>{result.prompt}</p></details>}
    </div>
      {matrix && <button className="btn sm" onClick={() => void copyTable()}><Copy size={14} />{copied || 'Copy table'}</button>}
    </header>
    {result.mode === 'gaps' && <GapCoverage result={result} />}
    {matrix ? <div className="ri-table-scroll" tabIndex={0} aria-label="Evidence comparison">
      <table><thead><tr>{['Paper', 'Method', 'Dataset or sample', 'Finding', 'Limitation'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{result.items.map((i, index) => <tr key={index}>
        <th scope="row">{i.title}<p className="ri-source-name">{i.sources[0]?.location === 'Abstract' ? 'Abstract only' : byId.get(i.sources[0]?.articleId)?.access}</p>{quotes(i)}</th><td>{i.method}</td><td>{i.dataset}</td><td>{i.answer}</td><td>{i.limitation}</td>
        </tr>)}</tbody>
      </table>
    </div> : result.items.map((i, index) => <article key={index}>
      <h4>{i.title}</h4>
      {verified && <p className="ri-source-name">{byId.get(i.sources[0]?.articleId)?.title}</p>}
      {result.mode === 'gaps' ? <GapPlan item={i} /> : <p>{i.answer}</p>}
      {quotes(i)}
    </article>)}
    {!!missing.length && <details className="ri-missing"><summary>{paperCount(missing.length)} without a verified quotation</summary>
      {missing.map(id => <p key={id}>{byId.get(id)?.title ?? 'Unavailable source'}</p>)}</details>}
    <footer><CheckCheck size={16} /><span>Quotes match the source text. The interpretation is AI-generated and needs review.</span></footer>
  </section>
}

function LocalEvidence({ articles, claim, passages }: { articles: Article[]; claim: string; passages?: Passage[] }): JSX.Element {
  const [id, setId] = useState('')
  const [pages, setPages] = useState<Passage[]>()
  const [error, setError] = useState('')
  const paper = articles.find(a => a.id === id) ?? articles[0]
  const saved = passages?.filter(s => s.articleId === paper?.id) ?? []
  useEffect(() => {
    let alive = true
    setPages(undefined)
    setError('')
    if (!paper) return
    const timer = setTimeout(() => {
      void window.api.passages(paper.id, claim).then(p => { if (alive) setPages(p) })
        .catch(e => { if (alive) setError(errorMessage(e)) })
    }, 350)
    return () => { alive = false; clearTimeout(timer) }
  }, [paper?.id, claim])
  return <section className="card ri-local">
    <h3><BookOpen size={17} />Source passages</h3>
    <select aria-label="Inspect cited paper" className="input" value={paper?.id} onChange={e => setId(e.target.value)}>
      {articles.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}
    </select>
    {!!saved.length && <><h4>Quoted in this review</h4>
      {saved.map((s, i) => <Quote key={i} source={s} paper={paper} />)}</>}
    <p className="hint">Related passages ranked by shared terms. Check the context and meaning in the original source.</p>
    {error ? <p className="alert" role="alert">{error}</p> : !pages ? <p role="status">Finding passages…</p> :
      pages.length ? pages.map((s, i) => <Quote key={i} source={s} paper={paper} />) : <p>No readable passages found. Attach the original PDF in Library.</p>}
  </section>
}

export default function Insights({ mode }: { mode: ResearchMode }): JSX.Element {
  const { workspace, project, articles, analyses, loading, setProject } = useResearch()
  const { state, dispatch } = useStore()
  const tool = tools[mode]
  const verify = mode === 'verify'
  const compareReviews = mode === 'matrix' || mode === 'gaps'
  const readable = articles.filter(a => a.file || a.abstract?.trim())
  const id = { projectId: project.id, mode }
  const job = useSyncExternalStore(analyses.subscribe, analyses.status)
  const current = useSyncExternalStore(analyses.subscribe, () => analyses.read(id))
  const busy = inProgress(job) && analyses.owns(id)
  const otherJob = job && inProgress(job) && !busy ? job : undefined
  const history = workspace.results.filter(r => r.projectId === project.id && r.mode === mode).sort((a,b) => b.createdAt - a.createdAt)
  const recent = mode === 'matrix' ? history[0] : undefined
  const tab = current ?? newTab(mode, recent?.scope.filter(key => articles.some(a => a.id === key)) ??
    (verify ? [] : readable.slice(0, 12).map(a => a.id)), [], recent)
  const { ids, selection, prompt, filter, error, sourceTab, runId, result } = tab
  const edit = (patch: Partial<AnalysisTab>) => analyses.edit(id, { ...(analyses.read(id) ?? tab), ...patch })
  const setPrompt = (value: string) => edit({ prompt: value })
  const setFilter = (value: string) => edit({ filter: value })
  const [runs, setRuns] = useState<RunSummary[]>([])
  const output = useRef<HTMLDivElement>(null)
  const selected = articles.filter(a => ids.includes(a.id))
  const usable = selected.some(a => !!a.file || !!a.abstract?.trim())
  const matches = (s: string): boolean => s.toLowerCase().includes(filter.trim().toLowerCase())
  const visible = articles.filter(a => matches([a.title, a.year, ...a.authors].join(' ')))
    .sort((a,b) => Number(selection.includes(b.id)) - Number(selection.includes(a.id)))
  const reviewIds = new Set(workspace.claims.map(c => c.runId))
  const reviewed = runs.filter(r => reviewIds.has(r.runId))
  const run = reviewed.find(r => r.runId === runId) ?? reviewed[0]
  const claims = workspace.claims.filter(c => c.runId === run?.runId && matches(c.text))
  const showClaims = verify && !sourceTab && !!run
  const needsInput = verify || mode === 'chat'
  const choice = (busy && job?.provider) || chooseProvider(state.tools, state.settings?.provider)
  const connected = available(state.tools, choice)
  const valid = !inProgress(job) && connected && usable && (!needsInput || !!prompt.trim()) && !!ids.length && ids.length <= 40
  const provider = choice === 'chatgpt' ? 'ChatGPT' : 'Claude'
  const change = (next: string[]): void => edit({ ids: next, error: '', result: undefined })

  useEffect(() => {
    if (!job || !analyses.owns(id) || inProgress(job)) return
    analyses.seen(id)
  }, [analyses, job, project.id, mode])
  useEffect(() => {
    if (!result || busy || error) return
    const frame = requestAnimationFrame(() => output.current?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [result?.id, busy, error])

  useEffect(() => {
    if (!verify && !compareReviews) return
    let alive = true
    void window.api.listRuns().then(all => {
      if (alive) setRuns(all.filter(r => r.kind === 'review' && (r.projectId ?? 'general') === project.id))
    }).catch(e => { if (alive) edit({ error: errorMessage(e) }) })
    return () => { alive = false }
  }, [project.id, verify, compareReviews, workspace.claims.length])

  const choose = (c: Claim): void => {
    const cited = c.ids.filter(key => articles.some(a => a.id === key))
    edit({ ids: cited, prompt: c.text, result: undefined, error: cited.length !== c.ids.length || !cited.length ?
      'Some cited papers are missing from this project. Check your selection in Papers.' : '' })
  }
  const submit = (): void => {
    if (!valid) return
    void analyses.run({ ...id, provider: choice, ids, prompt: prompt.trim() || tool.hint }, tab)
  }
  const openHistory = (key: string): void => {
    const r = history.find(item => item.id === key)
    if (!r) return edit({ result: undefined, error: '' })
    edit({ result: r, error: '', prompt: mode === 'chat' ? '' : r.prompt, ids: r.scope.filter(i => articles.some(a => a.id === i)) })
  }

  const sameChat = mode === 'chat' && result ? history.filter(r => r.id !== result.id && r.createdAt < result.createdAt && r.scope.length === result.scope.length && r.scope.every(id => result.scope.includes(id))) : []
  return <Page title={tool.title} lead={tool.lead} actions={history.length ? <div className="ri-history">
    <History size={15} /><select aria-label="Saved analyses" value={result?.id ?? ''} disabled={busy} onChange={e => openHistory(e.target.value)}>
      <option value="">History ({history.length})</option>
      {history.map(r => <option key={r.id} value={r.id}>{(r.displayTitle ?? r.prompt).slice(0, 74)} · {date(r.createdAt)}</option>)}
    </select></div> : undefined}>
    {!articles.length && loading ? <p role="status">Opening the project library…</p> : !articles.length ? <section className="card empty ri-empty">
      <tool.icon size={28} /><h3>Add papers to {project.name}</h3><p>Import PDFs in Library or run a literature review to get started.</p>
      <button className="btn primary" onClick={() => dispatch({ t: 'screen', screen: 'library' })}>Open Library <ArrowUpRight size={15} /></button>
    </section> : <div className="ri">
      <div className="ri-columns">
        <section className="card ri-selection" aria-label="Sources">
          {verify && !!run ? <div className="ri-tabs">
            <button disabled={busy} aria-pressed={showClaims} onClick={() => { edit({ sourceTab: false, filter: '' }) }}>Review claims</button>
            <button disabled={busy} aria-pressed={!showClaims} onClick={() => { edit({ sourceTab: true, filter: '' }) }}>Papers ({ids.length})</button>
          </div> : <div className="ri-heading"><h3>Project papers</h3><span>{ids.length} selected</span></div>}
          {compareReviews && !!reviewed.length && <select className="input" aria-label="Select papers from review"
            disabled={busy} value="" onChange={e => {
              const chosen = readable.filter(a => a.runs.some(r => r.id === e.target.value && r.projectId === project.id))
                .slice(0, 40).map(a => a.id)
              edit({ ids: chosen, selection: chosen, filter: '', result: undefined,
                error: chosen.length ? '' : 'No readable papers from that review are available in this project.' })
            }}>
            <option value="" disabled>Select papers from review…</option>
            {reviewed.map(r => <option key={r.runId} value={r.runId}>{date(r.startedAt)} · {r.title}</option>)}
          </select>}
          {showClaims && <select aria-label="Choose literature review" className="input" disabled={busy} value={run.runId} onChange={e => { edit({ runId: e.target.value, prompt: '', filter: '', ids: [], result: undefined, error: '' }) }}>
            {reviewed.map(r => <option key={r.runId} value={r.runId}>{date(r.startedAt)} · {r.title}</option>)}
          </select>}
          <div className="ri-search"><Search size={15} /><input type="search" disabled={busy} className="input" aria-label={showClaims ? 'Find a claim' : 'Find a paper'} placeholder={showClaims ? 'Find a claim' : 'Find a paper'} value={filter} onChange={e => setFilter(e.target.value)} /></div>
          {!showClaims && <div className="ri-bulk">
            <button className="link" disabled={busy || !visible.length} onClick={() => change(visible.filter(a => a.file || a.abstract).slice(0,40).map(a => a.id))}>Select {visible.length > 40 ? 'first 40' : 'readable'}</button>
            <button className="link" disabled={busy || !ids.length} onClick={() => change([])}>Clear</button>
          </div>}
          <div className="ri-list">
            {showClaims ? claims.map((c, i) => <button key={i} disabled={busy} title={c.text} aria-pressed={c.text === prompt} onClick={() => choose(c)}>
              <span>{c.text}</span><small>{paperCount(c.ids.length)} cited</small></button>)
              : visible.map(a => <label key={a.id}>
                <input type="checkbox" checked={ids.includes(a.id)} disabled={busy || (!ids.includes(a.id) && ids.length >= 40)} onChange={e => change(e.target.checked ? [...ids, a.id] : ids.filter(id => id !== a.id))} />
                <div><span title={a.title}>{a.title}</span><small>{[a.year, a.access].filter(Boolean).join(' · ')}</small></div>
              </label>)}
            {!(showClaims ? claims : visible).length && <p className="hint">No matches. Try another search.</p>}
          </div>
        </section>
        <section className="card ri-editor">
          <h3><tool.icon size={19} /><label htmlFor="ri-question">{tool.label}</label></h3>
          <textarea id="ri-question" rows={4} className="input" value={prompt} disabled={busy} placeholder={tool.hint}
            onChange={e => setPrompt(e.target.value)} onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') void submit() }} />
          {verify ? <p className="hint">{run ? 'Choose a review claim to load its cited papers. Switch to Papers to adjust the selection.' : 'No saved review claims here yet. Enter a claim and choose papers to inspect.'}
            {selected.length > 0 && !!prompt.trim() && <> <button className="link" onClick={() => output.current?.querySelector('.ri-local')?.scrollIntoView({ block: 'start' })}>Inspect passages offline</button></>}
          </p>
            : <div className="ri-suggestions">{tool.suggestions.map(s => <button key={s} type="button" disabled={busy} onClick={() => setPrompt(s)}>{s}</button>)}</div>}
          <div className="ri-send">
            <div><strong>{paperCount(ids.length)} selected</strong>{connected ? <p>{provider} receives your question, selected excerpts{project.memory ? ', project notes' : ''}{mode === 'chat' ? ' and recent turns for this selection' : ''}.</p> : <p>{!state.tools ? 'Checking connection…' : <button className="link" onClick={() => dispatch({ t:'screen', screen:'setup' })}>Connect an AI provider in Setup</button>}</p>}</div>
            {busy ? <button className="btn stop" disabled={job?.phase === 'stopping'} onClick={() => void analyses.stop(id)}><Square size={13} />{job?.phase === 'stopping' ? 'Stopping…' : 'Stop'}</button>
              : <button className="btn primary" onClick={() => void submit()} disabled={!valid}><Send size={15} />{tool.action}</button>}
          </div>
          {busy && <p className="ri-status" role="status"><LoaderCircle size={15} />{job?.phase === 'stopping' ? 'Stopping analysis…' : 'Reading excerpts and matching quotes… You can switch tabs.'}</p>}
          {otherJob && <p className="ri-status" role="status">Another analysis is running.
            <button className="link" onClick={() => {
              if (otherJob.projectId !== project.id) setProject(otherJob.projectId)
              dispatch({ t: 'screen', screen: otherJob.mode })
            }}>View progress</button>
          </p>}
          {!busy && (!!ids.length && !usable) && <p className="hint">Attach a PDF in Library or select a paper with readable text.</p>}
          {ids.length > 40 && <p className="hint">Narrow the selection to 40 papers.</p>}
          {error && <p role="alert" className="alert">{error}</p>}
        </section>
      </div>
      <div className="ri-output" ref={output}>
        {result && (!busy || mode === 'chat') && <Results key={result.id} result={result} articles={articles} />}
        {!!sameChat.length && <details className="ri-earlier"><summary>Earlier questions for this selection ({sameChat.length})</summary>
          {sameChat.map(r => <Results key={r.id} result={r} articles={articles} />)}</details>}
        {verify && !!selected.length && !!prompt.trim() && <LocalEvidence articles={selected} claim={prompt}
          passages={workspace.claims.find(c => c.runId === run?.runId && c.text === prompt && c.ids.length === selected.length &&
            selected.every(a => c.ids.includes(a.id)))?.passages} />}
      </div>
    </div>}
  </Page>
}
