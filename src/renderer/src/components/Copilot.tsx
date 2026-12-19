import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, BookOpen, Check, Copy, History, LoaderCircle, MessageSquareText, Scale, Send, Square } from 'lucide-react'
import type { ProviderId } from '../../../shared/ipc'
import { PROVIDERS, available, chooseProvider, providerStatus } from '../../../shared/providers'
import type { Article } from '../../../shared/research'
import type { StudioTurn } from '../../../shared/studio'
import { errorMessage, useResearch } from '../research'
import { openReader } from '../reader-link'
import { useStore } from '../store'
import './copilot.css'

type Mode = 'chat' | 'contradictions'
const prompts = {
  chat: ['What is the strongest evidence for my research question?', 'What should I investigate next?'],
  contradictions: ['Where do the findings disagree, and could the methods explain why?', 'Which apparent conflicts involve different populations or outcomes?']
}

function Answer({ turn, papers }: {turn: StudioTurn; papers: Map<string, Article>}): JSX.Element {
  const [copied, copy] = useState('')
  const refs = useRef<(HTMLDetailsElement | null)[]>([])
  function show(i: number): void {
    const detail = refs.current[i]
    if (!detail) return
    detail.open = true
    detail.querySelector('summary')?.focus({ preventScroll: true })
    detail.scrollIntoView({ block: 'nearest' })
  }
  async function copyAnswer(): Promise<void> {
    const sources = turn.sources.map((s, i) =>
      '[' + (i + 1) + '] ' + (papers.get(s.articleId)?.title ?? 'Unavailable source') + ' · ' + s.location + '\n' + s.text)
    try {
      await navigator.clipboard.writeText([turn.answer, ...sources].join('\n\n'))
      copy('Copied')
    } catch { copy('Copy failed') }
  }
  return <article className="card co-answer">
    <header><div>
      <time dateTime={new Date(turn.createdAt).toISOString()}>{new Date(turn.createdAt).toLocaleString(undefined, {dateStyle:'medium', timeStyle:'short'})}</time>
      <h3>{turn.prompt}</h3></div>
      <button className="btn sm" onClick={() => void copyAnswer()}>{copied === 'Copied' ? <Check size={14}/> : <Copy size={14}/>}{copied || 'Copy with sources'}</button>
    </header>
    <div className="co-prose">{turn.answer.split(/(\[\d+\])/).map((text, i) => {
      const number = Number(text.match(/^\[(\d+)\]$/)?.[1])
      return turn.sources[number - 1] ? <button key={i} className="co-cite" aria-label={'Show source ' + number}
        onClick={() => show(number - 1)}>{text}</button> : text
    })}</div>
    {turn.sources.length ? <section className="co-sources">
      <h4><BookOpen size={15}/>Source passages <span>{turn.sources.length}</span></h4>
      {turn.sources.map((source, i) => {
        const article = papers.get(source.articleId)
        const page = source.location.match(/^Page\s+(\d+)/i)
        return <details key={i} ref={el => { refs.current[i] = el }}>
          <summary><b>[{i + 1}]</b> {article?.title ?? 'Paper unavailable'} <span>· {source.location}</span></summary>
          <blockquote>{source.text}</blockquote>
          {article && <button className="link" onClick={() => openReader(article.id, page ? Number(page[1]) : undefined)}>
            Open in reader <ArrowUpRight size={13}/></button>}
        </details>
      })}
    </section> : <p className="co-muted">No paper excerpts are attached to this answer.</p>}
  </article>
}

export default function Copilot(): JSX.Element {
  const { project } = useResearch()
  return <ProjectCopilot key={project.id}/>
}

function ProjectCopilot(): JSX.Element {
  const { project, articles, loading } = useResearch()
  const { state, dispatch } = useStore()
  const [mode, change] = useState<Mode>('chat')
  const [inputs, write] = useState({ chat: '', contradictions: '' })
  const [explicit, scope] = useState(false)
  const [ids, select] = useState<string[]>([])
  const [filter, search] = useState('')
  const [turns, setTurns] = useState<StudioTurn[]>([])
  const [ready, loaded] = useState(false)
  const [error, fail] = useState('')
  const [busy, work] = useState(false)
  const [stopping, stop] = useState(false)
  const [provider, prefer] = useState<ProviderId>()
  const [limit, expand] = useState(8)
  const tools = state.tools
  const selected = provider ?? chooseProvider(tools, 'chatgpt')
  const connected = available(tools, selected)
  const api = window.api.studio
  const active = useRef(false)
  const composer = useRef<HTMLTextAreaElement>(null)
  const papers = new Map(articles.map(a => [a.id, a]))
  const chosen = ids.filter(id => papers.has(id))
  const total = explicit ? chosen.length : articles.length
  const relevant = articles.filter(a => [a.title, a.doi, ...a.authors].join(' ').toLowerCase().includes(filter.trim().toLowerCase()))
  const history = turns.filter(t => t.projectId === project.id && t.mode === mode)
  const comparing = mode === 'contradictions'
  const prompt = inputs[mode]
  const invalid = total < (comparing ? 2 : explicit ? 1 : 0)
  const disabled = busy || loading || !ready || !connected || invalid || !prompt.trim()
  const edit = (value: string): void => write(all => ({ ...all, [mode]: value }))

  useEffect(() => {
    let live = true
    void api.turns(project.id).then(rows => {
      if (live) setTurns(rows.filter(r => r.projectId === project.id && (r.mode === 'chat' || r.mode === 'contradictions'))
        .sort((a, b) => b.createdAt - a.createdAt))
    }).catch(e => { if (live) fail(errorMessage(e)) }).finally(() => { if (live) loaded(true) })
    return () => {
      live = false
      if (active.current) void api.cancel(project.id).catch(() => {})
    }
  }, [project.id, api])

  async function ask(): Promise<void> {
    if (disabled || active.current) return
    active.current = true
    work(true)
    fail('')
    try {
      const turn = await api.ask({ mode, projectId: project.id, prompt: prompt.trim(), ids: explicit ? chosen : undefined, provider: selected })
      if (turn.projectId !== project.id || turn.mode !== mode) throw new Error('The response did not match this project.')
      setTurns(previous => [turn, ...previous.filter(t => t.id !== turn.id)])
      edit('')
    } catch (e) { fail(errorMessage(e)) }
    finally { active.current = false; work(false); stop(false) }
  }
  async function cancel(): Promise<void> {
    stop(true)
    try { await api.cancel(project.id) }
    catch (e) { fail(errorMessage(e)); stop(false) }
  }

  return <div className="page copilot">
    <header className="page-head"><div><h1>Research Copilot</h1>
      <p className="lead">Ask about {project.name} and check answers against the original passages.</p>
    </div></header>
    <div className="co-grid">
      <div className="co-main">
        <form className="card co-compose" onSubmit={e => { e.preventDefault(); void ask() }}>
          <div className="co-modes" role="group" aria-label="Analysis mode">
            {([['chat', MessageSquareText, 'Chat'], ['contradictions', Scale, 'Contradictions']] as const).map(([value, Icon, name]) =>
              <button key={value} type="button" disabled={busy} aria-pressed={mode === value}
                onClick={() => { change(value); fail(''); expand(8) }}><Icon size={16}/>{name}</button>)}
          </div>
          <label>{comparing ? 'Which findings should Copilot compare?' : 'Your question'}
            <textarea ref={composer} className="input" rows={4} maxLength={12000} disabled={busy} value={prompt}
              placeholder={comparing ? 'Compare the evidence for a claim, outcome or method…' : 'Ask about a finding, a method or your research plan…'}
              onChange={e => edit(e.target.value)} onKeyDown={e => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void ask() }
              }}/>
          </label>
          {!prompt && <div className="co-prompts">{prompts[mode].map(p => <button key={p} type="button" disabled={busy}
            onClick={() => { edit(p); composer.current?.focus() }}>{p}</button>)}</div>}
          <div className="co-submit">
            <select aria-label="AI provider" value={selected} disabled={busy} className="input" onChange={e => prefer(e.target.value as ProviderId)}>
              {PROVIDERS.map(({ id, name }) => <option key={id} value={id} disabled={!available(tools, id)}>
                {name}{!available(tools, id) ? ' · ' + providerStatus(tools, id) : ''}
              </option>)}
            </select>
            {busy ? <button type="button" className="btn" disabled={stopping} onClick={() => void cancel()}><Square size={14}/>{stopping ? 'Stopping…' : 'Stop'}</button> :
              <button type="submit" className="btn primary" disabled={disabled}><Send size={15}/>{comparing ? 'Compare findings' : 'Ask Copilot'}</button>}
          </div>
          {!connected && tools && <p className="co-muted">Connect a provider in <button type="button" className="link"
            onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>Setup</button> to send a question.</p>}
          {invalid && <p className="co-muted">{comparing ? 'Choose at least two papers to compare findings.' : 'Choose at least one paper or use the whole project.'}</p>}
          <p className="co-muted">Your provider receives the question, project notes, notebook context, relevant excerpts and recent history. Paper selection limits the excerpts. Verify interpretations against the cited passages.</p>
          {busy && <p role="status" className="co-wait"><LoaderCircle size={15}/>{stopping ? 'Stopping analysis…' : 'Checking the project evidence…'}</p>}
          {error && <p role="alert" className="alert">{error}</p>}
        </form>
        <div className="co-history"><History size={16}/><h2>{comparing ? 'Previous comparisons' : 'Project conversation'}</h2>
          {!!history.length && <span>Newest first</span>}</div>
        {!ready ? <p className="co-muted">Loading previous answers…</p> :
          !history.length && <p className="co-muted">Questions and answers will be saved here in this project.</p>}
        {history.slice(0, limit).map(turn => <Answer key={turn.id} turn={turn} papers={papers}/>)}
        {history.length > limit && <button className="btn" onClick={() => expand(limit + 8)}>Show older answers</button>}
      </div>
      <aside className="card co-scope">
        <h2><BookOpen size={17}/>Paper selection</h2>
        <label><input type="radio" name="co-scope" disabled={busy} checked={!explicit} onChange={() => scope(false)}/>
          Whole project <span>{articles.length}</span></label>
        <label><input type="radio" name="co-scope" disabled={busy} checked={explicit} onChange={() => scope(true)}/>
          Choose papers <span>{chosen.length}/40</span></label>
        {explicit ? <>
          <input type="search" className="input" aria-label="Find project papers" placeholder="Title, author or DOI" value={filter} onChange={e => search(e.target.value)}/>
          <div className="co-library">
            {relevant.map(a => <label key={a.id}><input type="checkbox" checked={chosen.includes(a.id)}
              disabled={busy || (!chosen.includes(a.id) && chosen.length >= 40)}
              onChange={e => select(e.target.checked ? [...chosen, a.id] : chosen.filter(id => id !== a.id))}/>
              <div>{a.title}<small>{[a.year, a.access].filter(Boolean).join(' · ')}</small></div></label>)}
            {!relevant.length && <p className="co-muted">No matching project papers.</p>}
          </div>
          {chosen.length > 0 && <button className="link" disabled={busy} onClick={() => select([])}>Clear selection</button>}
        </> : <p className="co-muted">{total ? 'Copilot prioritizes up to 40 relevant papers for each question.' :
          'You can ask about your project notes. Add papers for source-based answers.'}</p>}
        <button className="btn sm" type="button" onClick={() => dispatch({ t: 'screen', screen: 'library' })}>Open library <ArrowUpRight size={14}/></button>
      </aside>
    </div>
  </div>
}
