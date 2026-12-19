import { useEffect, useRef, useState } from 'react'
import type { ToolCheck } from '../../../shared/ipc'
import { useStore, setupReady } from '../store'
import { CheckMark, Icon, Page, StrikeMark } from './ui'

const INFO: Record<ToolCheck['id'], { name: string; why: string; required: string }> = {
  claude: { name: 'Claude Code', why: 'Uses your Claude plan as the AI. The copy inside the Claude desktop app counts too.', required: 'Claude or ChatGPT' },
  codex: { name: 'Codex (ChatGPT)', why: 'Uses your ChatGPT plan as the AI, through “Sign in with ChatGPT”.', required: 'Claude or ChatGPT' },
  latex: { name: 'LaTeX', why: 'Compiles the paper into a PDF. Tectonic downloads missing packages by itself.', required: 'Full papers' },
  python: { name: 'Python', why: 'Only for drawing plots from your experiment data. Papers without plots work without it.', required: 'Optional' }
}

const STATE_LABEL: Record<ToolCheck['state'], string> = {
  ok: 'Ready',
  missing: 'Not installed',
  'not-signed-in': 'Not signed in',
  error: 'Problem',
  checking: 'Checking'
}

const cleanErr = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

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
      setErr(cleanErr(e))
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
      setErr(cleanErr(e))
    }
  }

  const ready = setupReady(tools)
  const hasCli = !!tools?.some((t) => (t.id === 'claude' || t.id === 'codex') && t.state === 'ok')

  return (
    <Page
      title="Setup"
      lead="Connect one AI provider to review literature or ask for help. Add LaTeX to write full papers."
      actions={
        <button className="btn ghost" disabled={state.checking} onClick={() => void recheck()}>
          <Icon name="refresh" />
          {state.checking ? 'Checking…' : 'Check again'}
        </button>
      }
    >
      <p className="notice" style={{ marginBottom: 18 }}>You can choose Claude or ChatGPT for each paper, review or help question.</p>
      {err && <p className="alert" style={{ marginBottom: 18 }}>{err}</p>}

      <section className="card" aria-label="What this computer has">
        <div className="galley-head">
          <span>Checklist · {tools ? tools.length : 4} items</span>
          <span className="num">{tools ? `${tools.filter((t) => t.state === 'ok').length} of ${tools.length} ready` : 'checking…'}</span>
        </div>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {(tools ?? []).map((t, i) => {
            const info = INFO[t.id]
            const needsSignIn = t.canSignIn && (t.state === 'not-signed-in' || t.state === 'error')
            const blocking = t.state !== 'ok' && t.id === 'latex'
            return (
              <li key={t.id} className={'gline tool-line ' + (t.state === 'ok' ? 'done' : blocking ? 'failed' : 'todo')}>
                <span className="gno">{i + 1}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="gname">
                    {info.name} <span className="req">{info.required}</span>
                  </div>
                  <div className="gwhy">{info.why}</div>
                  <div className="gdetail tool-detail" title={t.detail}>{t.detail || '\u00a0'}</div>
                </div>
                <div className="gmark tool-act">
                  {t.state === 'missing' && t.installable && (
                    <button className="btn primary sm" disabled={!!busy} onClick={() => void install(t.id)}>
                      <Icon name="download" />
                      {busy === t.id ? 'Installing…' : 'Install'}
                    </button>
                  )}
                  {needsSignIn && (
                    <button className="btn primary sm" onClick={() => void signIn(t.id as 'claude' | 'codex')}>
                      <Icon name="key" />
                      Sign in
                    </button>
                  )}
                  {signing[t.id] && t.state !== 'ok' && (
                    <button className="btn sm" onClick={() => void recheck()}>I've signed in, check again</button>
                  )}
                  {t.state === 'ok' ? (
                    <><span>Ready</span><span className="mk"><CheckMark /></span></>
                  ) : blocking ? (
                    <><span style={{ color: 'var(--red)' }}>Needed</span><span className="mk"><StrikeMark /></span></>
                  ) : (
                    <span className="todo-text">{STATE_LABEL[t.state]}</span>
                  )}
                </div>
              </li>
            )
          })}
          {!tools && (
            <li className="gline pending">
              <span className="gno">·</span>
              <div className="gdetail">Looking for Claude Code, Codex, LaTeX and Python on this computer…</div>
              <span />
            </li>
          )}
        </ol>
      </section>

      {(busy || state.setupLog.length > 0) && (
        <section className="card" style={{ marginTop: 18 }}>
          <div className="card-head"><h3>Install progress</h3></div>
          <div className="logbox" ref={logRef} style={{ marginTop: 0 }}>
            {state.setupLog.map((l, i) => (
              <div key={i} className={'logline ' + l.level}>{l.message}</div>
            ))}
            {state.setupLog.length === 0 && <div className="logline">Starting…</div>}
          </div>
        </section>
      )}

      <div className="setup-foot">
        <button className="btn primary big" disabled={!ready} onClick={() => dispatch({ t: 'screen', screen: 'new' })}>
          <Icon name="plus" />
          Start a paper
        </button>
        <button className="btn big" disabled={!hasCli} onClick={() => dispatch({ t: 'screen', screen: 'review' })}>Literature review</button>
        {!ready && tools && <span className="muted">{hasCli ? 'Full papers also need LaTeX.' : 'Connect Claude or ChatGPT.'}</span>}
      </div>
    </Page>
  )
}
