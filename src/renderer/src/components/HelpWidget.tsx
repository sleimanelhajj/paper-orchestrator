import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { Icon } from './ui'
import type { ProviderId } from '../../../shared/ipc'

const suggestions: Record<string, string> = {
  'Literature review': 'How do I include papers and give the review some context?',
  'New paper': 'Can the agent prepare my idea and experiment log?',
  'Run progress': 'How can I tell what the agents are doing?',
  Runs: 'How do I reopen a review or find a PDF?',
  Library: 'How do I get more full-text papers?',
  Setup: 'What do I need for my first run?',
  Settings: 'Which model handles my review?',
  Skills: 'How do I use a skill for just one paper?'
}
type Turn = { question: string; answer: string }
interface Props { screen: string; open: boolean; onOpen: (open: boolean) => void }

export default function HelpWidget({ screen, open, onOpen }: Props): JSX.Element {
  const { state, dispatch } = useStore()
  const [provider, setProvider] = useState<ProviderId>()
  const choice = provider ?? state.settings?.provider ?? 'claude'
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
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
  }, [open, pending, turns])
  const ask = async (text: string): Promise<void> => {
    const q = text.trim()
    if (!q || pending) return
    setPending(q)
    setError('')
    setQuestion('')
    try {
      const answer = await window.api.askHelp(q, choice, screen, turns.slice(-3))
      setTurns(old => [...old.slice(-19), { question: q, answer }])
    } catch (err) {
      setQuestion(q)
      setError(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err))
    } finally { setPending('') }
  }
  return <div className="help-widget" onKeyDown={e => { if (open && e.key === 'Escape') stop() }}>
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
          <button onClick={() => void ask(suggestions[screen] ?? 'How do I get started?')}>{suggestions[screen] ?? 'How do I get started?'} <Icon name="arrow" /></button>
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
          <select aria-label="Answer with" className="input" disabled={!!pending} value={choice} onChange={e => {
            setProvider(e.target.value as ProviderId); setTurns([]); setError('')
          }}><option value="claude">Claude</option><option value="chatgpt">ChatGPT</option></select>
          <button className="link" onClick={() => { onOpen(false); dispatch({ t: 'screen', screen: 'help' }) }}>Guides</button>
          {pending ? <button className="btn" onClick={() => void window.api.cancelHelp()}>Stop</button> :
            <button className="btn primary" disabled={!question.trim()} onClick={() => void ask(question)}>Send <Icon name="arrow" /></button>}
        </div>
        <p className="hint">Uses your plan and recent chat. No research files attached.</p>
      </div>
    </section>}
    <button className="help-launch" ref={launcher} aria-expanded={open} aria-controls={open ? 'assistant' : undefined} aria-label={open ? 'Minimize AI help' : 'Ask AI'}
      onClick={() => open ? stop() : onOpen(true)}><Icon name={open ? 'close' : 'chat'} />{!open && 'Ask AI'}</button>
  </div>
}
