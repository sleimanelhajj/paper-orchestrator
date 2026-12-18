import { useEffect, useState } from 'react'
import type { ProviderId } from '../../../shared/ipc'
import { useStore, setupReady } from '../store'
import { Field, Page, Segmented, Toggle } from './ui'

const curMonth = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function pick(files: string[], keys: string[], exts: string[], exclude?: string): string {
  const ok = (f: string): boolean => f !== exclude && exts.some((x) => f.toLowerCase().endsWith(x))
  for (const k of keys) {
    const hit = files.find((f) => ok(f) && f.toLowerCase().includes(k))
    if (hit) return hit
  }
  return ''
}

export default function NewPaper(): JSX.Element {
  const { state, dispatch } = useStore()
  const settings = state.settings
  const [title, setTitle] = useState('')
  const [dir, setDir] = useState('')
  const [files, setFiles] = useState<string[]>([])
  const [idea, setIdea] = useState('')
  const [log, setLog] = useState('')
  const [template, setTemplate] = useState('')
  const [provider, setProvider] = useState<ProviderId | ''>('')
  const [outDir, setOutDir] = useState('')
  const [plots, setPlots] = useState<boolean | null>(null)
  const [cutoff, setCutoff] = useState(curMonth())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const prov: ProviderId = provider || settings?.provider || 'claude'
  const out = outDir || settings?.outputDir || ''
  const usePlots = plots ?? settings?.usePlotting ?? true
  const tpl = template || state.templates[0]?.id || ''

  useEffect(() => {
    if (!provider && settings) setProvider(settings.provider)
  }, [settings, provider])

  const chooseFolder = async (): Promise<void> => {
    const p = await window.api.pickFolder('Choose the folder with your research materials')
    if (!p) return
    setDir(p)
    const list = (await window.api.listFiles(p)).filter((f) => !f.endsWith('/') && !f.endsWith('\\'))
    setFiles(list)
    const i = pick(list, ['idea'], ['.md', '.txt']) || list.find((f) => /\.(md|txt)$/i.test(f)) || ''
    setIdea(i)
    setLog(pick(list, ['log', 'experiment'], ['.md', '.txt'], i))
    if (!title) setTitle(p.split(/[\\/]/).filter(Boolean).pop() ?? '')
  }
  const chooseOut = async (): Promise<void> => {
    const p = await window.api.pickFolder('Choose where papers are saved')
    if (p) setOutDir(p)
  }

  const providerOk = setupReady(state.tools, prov)
  const canStart = !!(title.trim() && dir && idea && log && tpl && out && /^\d{4}-\d{2}$/.test(cutoff)) && !busy

  const start = async (): Promise<void> => {
    setBusy(true)
    setErr('')
    try {
      const runId = await window.api.startRun({
        title: title.trim(),
        materialsDir: dir,
        ideaFile: idea,
        experimentalLogFile: log,
        templateId: tpl,
        provider: prov,
        outputDir: out,
        usePlotting: usePlots,
        researchCutoff: cutoff
      })
      dispatch({ t: 'runStarted', runId, title: title.trim() })
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page title="New paper" lead="Point to your idea and experiment notes. The app outlines, researches, writes, and revises a LaTeX paper.">
      <div className="two-col">
        <div className="col">
          <Field label="Paper title" hint="Also names the run folder.">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Sparse attention for long documents" />
          </Field>

          <Field label="Materials folder">
            <div className="row">
              <button className="btn" onClick={chooseFolder}>{dir ? 'Change…' : 'Choose folder…'}</button>
              <span className="path" title={dir}>{dir || 'No folder chosen'}</span>
            </div>
          </Field>

          {dir && (
            <div className="row two">
              <Field label="Idea file">
                <select className="input" value={idea} onChange={(e) => setIdea(e.target.value)}>
                  <option value="">Choose a file</option>
                  {files.map((f) => <option key={f}>{f}</option>)}
                </select>
              </Field>
              <Field label="Experimental log">
                <select className="input" value={log} onChange={(e) => setLog(e.target.value)}>
                  <option value="">Choose a file</option>
                  {files.map((f) => <option key={f}>{f}</option>)}
                </select>
              </Field>
            </div>
          )}

          <Field label="Template">
            <select className="input" value={tpl} onChange={(e) => setTemplate(e.target.value)}>
              {state.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>

          <div className="row two">
            <Field label="Literature cutoff" hint="Papers newer than this month are left out.">
              <input className="input" type="month" value={cutoff} onChange={(e) => setCutoff(e.target.value)} />
            </Field>
            <Field label="Figures">
              <Toggle checked={usePlots} onChange={setPlots} label="Generate plots" />
            </Field>
          </div>
        </div>

        <div className="col">
          <Field label="Write with">
            <Segmented<ProviderId>
              value={prov}
              onChange={setProvider}
              options={[
                { value: 'claude', label: 'Claude', sub: 'Claude Code plan' },
                { value: 'chatgpt', label: 'ChatGPT', sub: 'Codex plan' }
              ]}
            />
            {!providerOk && state.tools && (
              <p className="warn-text">
                {prov === 'claude' ? 'Claude' : 'ChatGPT'} or LaTeX is not ready.{' '}
                <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>Open Setup</button>
              </p>
            )}
          </Field>

          <Field label="Save papers to">
            <div className="row">
              <button className="btn" onClick={chooseOut}>Change…</button>
              <span className="path" title={out}>{out || 'Set a default in Settings'}</span>
            </div>
          </Field>

          <aside className="card folder-hint">
            <h3>What goes in the folder</h3>
            <ul>
              <li>An idea file (.md): the problem, your approach, and why it matters.</li>
              <li>An experimental log (.md): setup, results, and numbers you want cited.</li>
              <li>Optional: a <code>figures/</code> subfolder with images to include.</li>
            </ul>
          </aside>
        </div>
      </div>

      {err && <p className="alert">{err}</p>}
      <div className="footer-bar">
        <button className="btn primary big" disabled={!canStart} onClick={start}>
          {busy ? 'Starting…' : 'Start writing'}
        </button>
        {!canStart && !busy && <span className="muted">Add a title, folder, idea file and log to begin.</span>}
      </div>
    </Page>
  )
}
