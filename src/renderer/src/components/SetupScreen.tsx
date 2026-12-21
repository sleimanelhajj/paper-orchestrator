import { useEffect, useRef, useState } from 'react'
import { BookOpenText, CheckCircle2, ChartNoAxesCombined, ChevronDown, Code2, Download, FileText, KeyRound, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react'
import type { ToolCheck } from '../../../shared/ipc'
import { useStore, setupReady } from '../store'
import { Page } from './ui'
import './setup.css'

const INFO = {
  codex: { icon: Sparkles, name: 'ChatGPT', button: 'Install Codex', why: 'Use your ChatGPT account through the Codex CLI.' },
  claude: { icon: Code2, name: 'Claude', button: 'Install Claude Code', why: 'Use Claude Code with your Claude account.' },
  latex: { icon: BookOpenText, name: 'LaTeX + BibTeX', button: 'Install Tectonic', why: 'Compile a paper and its bibliography into a PDF.' },
  python: { icon: ChartNoAxesCombined, name: 'Python + matplotlib', button: 'Install plotting tools', why: 'Draw plots from experimental data. Optional for papers.' },
  pdflatex: { icon: FileText, name: 'pdfLaTeX + BibTeX', button: 'Install MiKTeX', why: 'For templates such as AAAI that require pdfLaTeX. Includes standalone BibTeX.' }
} as const

const cleanErr = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export default function SetupScreen(): JSX.Element {
  const { state, dispatch, recheck } = useStore()
  const [busy, setBusy] = useState<ToolCheck['id']>()
  const [signing, setSigning] = useState<'codex' | 'claude'>()
  const [failure, setFailure] = useState<{ id?: ToolCheck['id']; text: string }>()
  const logRef = useRef<HTMLDivElement>(null)
  const { tools, checking, setupLog } = state
  const blocked = checking || !!busy

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [setupLog.length])

  const check = async (): Promise<void> => {
    setFailure(undefined)
    try { await recheck() } catch (e) { setFailure({ text: cleanErr(e) }) }
  }
  useEffect(() => {
    if (!signing || tools?.some(t => t.id === signing && t.state === 'ok')) return
    const refresh = (): void => { if (!blocked) void check() }
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [signing, blocked, tools])

  const install = async (id: ToolCheck['id']): Promise<void> => {
    if (blocked) return
    setBusy(id)
    setFailure(undefined)
    dispatch({ t: 'clearSetupLog' })
    try {
      const result = await window.api.installTool(id)
      const updated = await recheck()
      const tool = updated?.find(t => t.id === id) ?? result
      if (tool.state !== 'ok' && tool.state !== 'not-signed-in')
        setFailure({ id, text: result.state === 'error' ? result.detail : tool.detail })
    } catch (e) { setFailure({ id, text: cleanErr(e) }) }
    finally { setBusy(undefined) }
  }
  const signIn = async (id: 'claude' | 'codex'): Promise<void> => {
    setFailure(undefined)
    try {
      await window.api.signIn(id)
      setSigning(id)
    } catch (e) { setFailure({ id, text: cleanErr(e) }) }
  }
  const row = (t: ToolCheck) => {
    const { id } = t
    const info = INFO[id]
    const ok = t.state === 'ok'
    const login = (id === 'codex' || id === 'claude') && t.state === 'not-signed-in'
    const active = busy === id
    const failed = failure?.id === id
    const needPlots = id === 'python' && t.detail.startsWith('Python is installed.')
    const button = id === 'python' ? needPlots ? 'Install matplotlib' : 'Install Python + matplotlib' : info.button
    return <div key={id} className="setup-row" data-tool={id}>
      <span className="setup-icon"><info.icon size={20} /></span>
      <div className="setup-meta"><h3>{info.name}</h3>
        <p>{active ? (setupLog.at(-1)?.message ?? 'Preparing installation…') :
          login ? signing === id ? 'Finish signing in, then return here or select Check again.' : t.detail :
          !ok && (id === 'python' || (id === 'pdflatex' && t.detail.startsWith('pdfLaTeX was'))) ? t.detail : info.why}</p>
        {ok && <details><summary>Installation details</summary><p>{t.detail}</p></details>}
        {failed && <p className="setup-error" role="alert">{failure?.text}
          {failure?.text.includes('App Installer') && <> <a className="link" href="https://apps.microsoft.com/detail/9nblggh4nns1" target="_blank" rel="noreferrer">Get App Installer</a></>}
        </p>}
        {!failed && t.state === 'error' && <p className="setup-error">{t.detail}</p>}
      </div>
      <div className="setup-action">
        {active ? <span className="setup-progress" role="status"><LoaderCircle size={16}/>Installing…</span> :
          ok ? <span className="setup-ok"><CheckCircle2 size={16}/>Ready</span> :
          login ? <button className="btn sm primary" disabled={blocked} onClick={() => void signIn(id)}><KeyRound size={15}/>Sign in</button> :
          t.installable ? <button className="btn sm" disabled={blocked} onClick={() => void install(id)}>
            <Download size={15}/>{failed ? 'Retry' : button}</button> : <span>Unavailable</span>}
      </div>
    </div>
  }
  const ready = setupReady(tools)
  const hasCli = !!tools?.some(t => (t.id === 'claude' || t.id === 'codex') && t.state === 'ok')
  return <Page title="Setup" lead="Connect one AI account to start. Install writing tools as you need them."
    actions={<button className="btn" disabled={blocked} onClick={() => void check()}>
      <RefreshCw size={15} />{checking ? 'Checking…' : 'Check again'}</button>}>
    <div className="setup-checklist">
      {failure && !failure.id && <p className="alert" role="alert">{failure.text}</p>}
      {!tools && !failure && <p role="status">Looking for tools on this computer…</p>}
      {tools && <>
        <section className="card"><header><h2>AI accounts</h2><span>{hasCli ? 'Connected' : 'Choose one'}</span></header>
          {tools.filter(t => t.canSignIn).map(row)}
        </section>
        <section className="card"><header><h2>Writing tools</h2><span>Optional for reviews</span></header>
          {tools.filter(t => !t.canSignIn).map(row)}
        </section>
        <p className="hint">Installing Codex, Claude Code, MiKTeX or Python through Windows Package Manager accepts the package and source terms. Tectonic and the plotting environment are saved with the app.</p>
      </>}
      {(busy || setupLog.length > 0) && <details className="setup-log card" open={!!busy}>
        <summary><ChevronDown size={15}/>Installation log</summary>
        <div ref={logRef} className="logbox" style={{ margin: 0 }}>
          {setupLog.map((l, i) => <div key={i} className={'logline ' + l.level}>{l.message}</div>)}
        </div>
      </details>}
      <div className="setup-foot">
        <button className="btn primary" disabled={!hasCli} onClick={() => dispatch({ t: 'screen', screen: 'review' })}>Literature review</button>
        <button className="btn" disabled={!ready} onClick={() => dispatch({ t: 'screen', screen: 'new' })}>Start a paper</button>
      </div>
    </div>
  </Page>
}
