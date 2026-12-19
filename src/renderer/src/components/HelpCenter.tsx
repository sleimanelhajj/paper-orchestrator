import { useEffect, useRef, useState } from 'react'
import { GUIDES } from '../../../shared/help'
import type { ProviderId } from '../../../shared/ipc'
import { useStore } from '../store'
import { Icon, Page } from './ui'

export default function HelpCenter(): JSX.Element {
  const { state, dispatch } = useStore()
  const [filter, setFilter] = useState('')
  const [provider, setProvider] = useState<ProviderId>()
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const choice = provider ?? state.settings?.provider ?? 'claude'
  const guides = GUIDES.filter(g => filter.toLowerCase().trim().split(/\s+/).every(word =>
    (g.group + ' ' + g.title + ' ' + g.body).toLowerCase().includes(word)))
  useEffect(() => () => { if (pending.current) void window.api.cancelHelp() }, [])
  const ask = async (): Promise<void> => {
    if (pending.current || !question.trim()) return
    pending.current = true
    setBusy(true)
    setErr('')
    setAnswer('')
    try {
      setAnswer(await window.api.askHelp(question.trim(), choice))
    } catch (e) {
      setErr(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  return (
    <Page title="Help Center" lead="Search the offline guides or ask a question about Paper Orchestrator.">
      <div className="help-grid">
        <section aria-label="Offline guides">
          <input type="search" className="input" aria-label="Search guides" placeholder="Search guides, e.g. figures or citations" value={filter} onChange={e => setFilter(e.target.value)} />
          <div className="card guides">
            {!guides.length && <div className="card-pad">No matching guides. <button className="link" onClick={() => setFilter('')}>Clear search</button></div>}
            {guides.map(g => <details key={g.title} open={filter.trim() && guides.length === 1 ? true : undefined}>
              <summary>{g.title}</summary><p>{g.body}</p>
              <button className="link" onClick={() => dispatch({ t: 'screen', screen: g.screen })}>{g.link} <Icon name="arrow" /></button>
            </details>)}
          </div>
        </section>
        <section className="card ask">
          <h2>Ask AI</h2>
          <p>Get an answer based on the built-in guides.</p>
          <label className="field-label" htmlFor="hp">Answer with</label>
          <select id="hp" className="input" value={choice} onChange={e => setProvider(e.target.value as ProviderId)} disabled={busy}>
            <option value="claude">Claude</option><option value="chatgpt">ChatGPT</option>
          </select>
          <label className="field-label" htmlFor="hq">Your question</label>
          <textarea id="hq" className="input" rows={4} placeholder="How do I save my review as a PDF?" value={question} maxLength={1200} onChange={e => { setQuestion(e.target.value); setAnswer(''); setErr('') }} disabled={busy} />
          <p className="hint">Uses your selected plan. Leave out sensitive information. No research files are attached.</p>
          {busy ? <button className="btn" onClick={() => void window.api.cancelHelp()}>Stop answer</button> :
            <button className="btn primary" disabled={!question.trim()} onClick={() => void ask()}>Ask AI <Icon name="arrow" /></button>}
          <div role="status">{busy && 'Looking through the guide…'}{answer && <p className="answer">{answer}</p>}</div>
          {err && <p role="alert" className="alert">{err}</p>}
          {state.tools && !state.tools.some(t => t.id === (choice === 'claude' ? 'claude' : 'codex') && t.state === 'ok') &&
            <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>Connect your provider in Setup</button>}
        </section>
      </div>
    </Page>
  )
}
