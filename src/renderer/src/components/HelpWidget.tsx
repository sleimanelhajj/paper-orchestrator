import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { Icon } from './ui'
import { available, chooseProvider, PROVIDERS } from '../../../shared/providers'
import type { ProviderId } from '../../../shared/ipc'

const suggestions: Record<string, string> = {
  'Evidence matrix': 'How do I compare papers from multiple folders?',
  'Gap finder': 'How do I find gaps using the papers in a folder?',
  Manuscript: 'How do I write my first chapter and review proposed edits?',
  Thesis: 'How do I check my thesis and revise a chapter?',
  'Literature review': 'How do I include papers and give the review some context?',
  'New paper': 'Can the agent prepare my idea and experiment log?',
  'Run progress': 'How can I tell what the agents are doing?',
  Runs: 'How do I reopen a review or find a PDF?',
  Library: 'How do I get more full-text papers?',
  Setup: 'What do I need for my first run?',
  Settings: 'Which model handles my review?',
  Skills: 'How do I use a skill for just one paper?'
}
type Turn = { provider: ProviderId; question: string; answer: string }
interface Props { screen: string; open: boolean; onOpen: (open: boolean) => void }

export default function HelpWidget({ screen, open, onOpen }: Props): JSX.Element {
  const { state, dispatch } = useStore()
  const [provider, setProvider] = useState<ProviderId>()
  const choice = chooseProvider(state.tools, provider ?? state.settings?.provider)
  const connected = available(state.tools, choice)
  const [question, setQuestion] = useState('')
  const [historyByProvider, setTurns] = useState<Turn[]>([])
  const turns = historyByProvider.filter(t => t.provider === choice)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const launcher = useRef<HTMLButtonElement>(null)
  const history = useRef<HTMLDivElement>(null)
  const stop = (): void => { onOpen(false); launcher.current?.focus() }
  useEffect(() => {
    if (!open) return
    if (!pending) input.current?.focus()
    if (history.current) history.current.scrollTop = history.current.scrollHeight
  }, [open, pending, historyByProvider, choice])
  const ask = async (text: string): Promise<void> => {
    const q = text.trim()
    if (!q || pending || !connected) return
    setPending(q)
    setError('')
    setQuestion('')
    try {
      const answer = await window.api.askHelp(q, choice, screen, turns.slice(-3).map(({ question, answer }) => ({ question, answer })))
      setTurns(old => [...old.slice(-19), { provider: choice, question: q, answer }])
    } catch (err) {
      setQuestion(q)
      setError(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err))
    } finally { setPending('') }
  }
  const compact = ['Manuscript','Thesis','Evidence matrix','Gap finder'].includes(screen)
  return <div className={compact ? 'help-widget help-compact' : 'help-widget'} onKeyDown={e => { if (open && e.key === 'Escape') stop() }}>
    {open && <section role="dialog" aria-labelledby="assistant-title" className="help-pop" id="assistant">
      <header>
        <div><h2 id="assistant-title">Ask AI</h2><p>On {screen}</p></div>
        {turns.length > 0 && !pending && <button className="link" onClick={() => { setTurns([]); setError('') }}>Clear chat</button>}
        <button className="btn sm ghost" aria-label="Close chat" onClick={stop}><Icon name="close" /></button>
      </header>
      <div className="chat-history" ref={history} role="log" aria-live="polite">
        {!turns.length && !pending && <div className="assistant-start">
          <h3>What would you like to do?</h3>
          <p>Get step-by-step help with Paper Orchestrator.</p>
          <button disabled={!connected} onClick={() => void ask(suggestions[screen] ?? 'How do I get started?')}>{suggestions[screen] ?? 'How do I get started?'} <Icon name="arrow" /></button>
        </div>}
        {turns.map((t, i) => <div key={i}><p className="question">{t.question}</p><p className="answer">{t.answer}</p></div>)}
        {pending && <><p className="question">{pending}</p><p className="hint">Checking the guide…</p></>}
        {error && <p role="alert" className="alert">{error}</p>}
      </div>
      <div className="chat-form">
        <textarea ref={input} aria-label="Ask about Paper Orchestrator" className="input" id="hq" rows={2} maxLength={1200} placeholder={turns.length ? 'Ask a follow-up…' : 'How do I…?'} disabled={!!pending}
          value={question} onChange={e => setQuestion(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(question) } }} />
        <div className="chat-controls">
          <select aria-label="Answer with" className="input" disabled={!!pending || !connected} value={choice} onChange={e => {
            setProvider(e.target.value as ProviderId); setTurns([]); setError('')
          }}>{PROVIDERS.map(({id,name}) => <option key={id} value={id} disabled={!available(state.tools,id)}>{name}{available(state.tools,id) ? '' : ' · Unavailable'}</option>)}</select>
          <button className="link" onClick={() => { onOpen(false); dispatch({ t: 'screen', screen: 'help' }) }}>Guides</button>
          {pending ? <button className="btn" onClick={() => void window.api.cancelHelp()}>Stop</button> :
            <button className="btn primary" disabled={!connected || !question.trim()} onClick={() => void ask(question)}>Send <Icon name="arrow" /></button>}
        </div>
        <p className="hint">{connected ? 'Uses your plan and recent chat. No research files attached.' : !state.tools ? 'Checking connection…' :
          <button className="link" onClick={() => { onOpen(false); dispatch({ t: 'screen', screen: 'setup' }) }}>Connect an AI provider in Setup</button>}</p>
      </div>
    </section>}
    <button className="help-launch" title={open ? 'Minimize AI help' : 'Ask AI about '+screen} ref={launcher} aria-expanded={open} aria-controls={open ? 'assistant' : undefined} aria-label={open ? 'Minimize AI help' : 'Ask AI'}
      onClick={() => open ? stop() : onOpen(true)}><Icon name={open ? 'close' : 'chat'} />{!open && !compact && 'Ask AI'}</button>
  </div>
}
