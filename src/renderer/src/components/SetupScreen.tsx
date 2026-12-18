import { useEffect, useRef, useState } from 'react'
import type { ToolCheck } from '../../../shared/ipc'
import { useStore, setupReady } from '../store'
import { Page } from './ui'

const INFO: Record<ToolCheck['id'], { name: string; why: string; required: string }> = {
  claude: { name: 'Claude Code', why: 'Lets the app use your Claude plan as the AI. Opus plans and reviews, Sonnet writes.', required: 'One of Claude or ChatGPT' },
  codex: { name: 'OpenAI Codex (ChatGPT)', why: 'Lets the app use your ChatGPT plan as the AI, through "Sign in with ChatGPT".', required: 'One of Claude or ChatGPT' },
  latex: { name: 'LaTeX (tectonic)', why: 'Compiles the paper into a PDF. Downloads missing packages on demand.', required: 'Required' },
  python: { name: 'Python', why: 'Only needed to draw plots from your experiment data. Papers without plots work without it.', required: 'Optional' }
}

const STATE_LABEL: Record<ToolCheck['state'], string> = {
  ok: 'Ready',
  missing: 'Not installed',
  'not-signed-in': 'Not signed in',
  error: 'Problem',
  checking: 'Checking'
}

export default function SetupScreen(): JSX.Element {
  const { state, dispatch, recheck } = useStore()
  const [busy, setBusy] = useState<string | null>(null)
  const [signing, setSigning] = useState<Record<string, boolean>>({})
  const [err, setErr] = useState('')
  const logRef = useRef<HTMLDivElement>(null)
  const tools = state.tools

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [state.setupLog.length])

  const install = async (id: ToolCheck['id']): Promise<void> => {
    setBusy(id)
    setErr('')
    dispatch({ t: 'clearSetupLog' })
    try {
      await window.api.installTool(id)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
    await recheck()
    setBusy(null)
  }
  const signIn = async (id: 'claude' | 'codex'): Promise<void> => {
    setErr('')
    try {
      await window.api.signIn(id)
      setSigning((s) => ({ ...s, [id]: true }))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  const ready = setupReady(tools, state.settings?.provider)
  const hasCli = !!tools?.some((t) => (t.id === 'claude' || t.id === 'codex') && t.state === 'ok')

  return (
    <Page title="Setup" lead="Paper Orchestrator uses programs already on your computer. Connect one AI account and LaTeX, and you are ready to write.">
      <p className="note">You only need one of Claude or ChatGPT. Connect whichever you pay for. You can switch for each paper.</p>
      {err && <p className="alert">{err}</p>}
      <div className="cards">
        {(tools ?? []).map((t) => {
          const info = INFO[t.id]
          const needsSignIn = t.state === 'not-signed-in'
          return (
            <section key={t.id} className={'card tool ' + t.state}>
              <div className="tool-top">
                <h3>{info.name}</h3>
                <span className={'badge ' + t.state}>{STATE_LABEL[t.state]}</span>
              </div>
              <p className="why">{info.why}</p>
              <p className="detail">{t.detail || ' '}</p>
              <div className="actions">
                {t.state === 'missing' && t.installable && (
                  <button className="btn primary" disabled={!!busy} onClick={() => install(t.id)}>
                    {busy === t.id ? 'Installing…' : 'Install'}
                  </button>
                )}
                {(needsSignIn || (t.state === 'error' && t.canSignIn)) && t.canSignIn && (
                  <button className="btn primary" onClick={() => signIn(t.id as 'claude' | 'codex')}>
                    Sign in
                  </button>
                )}
                {signing[t.id] && t.state !== 'ok' && (
                  <button className="btn" onClick={() => recheck()}>
                    I've signed in — recheck
                  </button>
                )}
                {t.state !== 'ok' && !(signing[t.id]) && (
                  <button className="btn ghost" disabled={state.checking} onClick={() => recheck()}>
                    Recheck
                  </button>
                )}
                <span className="req">{info.required}</span>
              </div>
            </section>
          )
        })}
        {!tools && <p className="muted">Checking your computer…</p>}
      </div>
      {(busy || state.setupLog.length > 0) && (
        <div className="card">
          <h3>Install progress</h3>
          <div className="logbox" ref={logRef}>
            {state.setupLog.map((l, i) => (
              <div key={i} className={'logline ' + l.level}>{l.message}</div>
            ))}
          </div>
        </div>
      )}
      <div className="footer-bar">
        <button className="btn ghost" disabled={state.checking} onClick={() => recheck()}>
          {state.checking ? 'Checking…' : 'Recheck all'}
        </button>
        <button className="btn primary" disabled={!ready} onClick={() => dispatch({ t: 'screen', screen: 'new' })}>
          Start a paper
        </button>
        {!ready && tools && (
          <span className="muted">{hasCli ? 'LaTeX is still needed.' : 'Connect Claude or ChatGPT, and install LaTeX.'}</span>
        )}
      </div>
    </Page>
  )
}
