import { useEffect, useState } from 'react'
import { DEFAULT_MODELS, type AppSettings, type ProviderId, type Role } from '../../../shared/ipc'
import { useStore } from '../store'
import { Field, Page, Segmented, Toggle } from './ui'

const ROLES: { id: Role; what: string }[] = [
  { id: 'planner', what: 'Plans the outline. Best with your strongest model.' },
  { id: 'critic', what: 'Reviews drafts and plots, then asks for fixes.' },
  { id: 'writer', what: 'Writes each section of the paper.' },
  { id: 'researcher', what: 'Searches, filters, and summarizes related work.' },
  { id: 'plotter', what: 'Writes the code that draws your figures.' },
  { id: 'fast', what: 'Small jobs like parsing titles. A cheap model is fine.' }
]
const PROVIDERS: { id: ProviderId; name: string }[] = [
  { id: 'claude', name: 'Claude' },
  { id: 'chatgpt', name: 'ChatGPT' }
]

export default function SettingsScreen(): JSX.Element {
  const { state, reloadSettings } = useStore()
  const [s, setS] = useState<AppSettings | null>(state.settings)
  const [version, setVersion] = useState('')
  const [saved, setSaved] = useState<'' | 'saving' | 'saved' | string>('')

  useEffect(() => {
    if (!s && state.settings) setS(state.settings)
  }, [state.settings, s])
  useEffect(() => {
    void window.api.appVersion().then(setVersion)
  }, [])

  if (!s) return <Page title="Settings"><p className="muted">Loading…</p></Page>
  const set = <K extends keyof AppSettings>(k: K, v: AppSettings[K]): void => {
    setS({ ...s, [k]: v })
    setSaved('')
  }
  const setModel = (p: ProviderId, r: Role, v: string): void => {
    setS({ ...s, models: { ...s.models, [p]: { ...s.models[p], [r]: v } } })
    setSaved('')
  }
  const num = (k: 'maxReflections' | 'plottingCriticRounds' | 'concurrency', min: number, max: number) => (
    <input
      className="input narrow"
      type="number"
      min={min}
      max={max}
      value={s[k]}
      onChange={(e) => set(k, Math.min(max, Math.max(min, Number(e.target.value) || min)))}
    />
  )
  const pickOut = async (): Promise<void> => {
    const p = await window.api.pickFolder('Choose where papers are saved')
    if (p) set('outputDir', p)
  }
  const save = async (): Promise<void> => {
    setSaved('saving')
    try {
      setS(await window.api.saveSettings(s))
      await reloadSettings()
      setSaved('saved')
    } catch (e) {
      setSaved('Could not save: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  return (
    <Page title="Settings" lead="Choose which AI does which job, and where your papers go.">
      <section className="card">
        <h3>Default provider</h3>
        <Segmented<ProviderId>
          value={s.provider}
          onChange={(v) => set('provider', v)}
          options={[
            { value: 'claude', label: 'Claude' },
            { value: 'chatgpt', label: 'ChatGPT' }
          ]}
        />
      </section>

      <section className="card">
        <h3>Models by role</h3>
        <p className="hint">Each step of a paper uses a different role, so strong models do the thinking and quicker ones do the volume. Leave a box empty to use the CLI's own default.</p>
        <div className="table-wrap">
          <table className="roles">
            <thead>
              <tr><th>Role</th>{PROVIDERS.map((p) => <th key={p.id}>{p.name}</th>)}</tr>
            </thead>
            <tbody>
              {ROLES.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.id}</strong>
                    <span className="role-what">{r.what}</span>
                  </td>
                  {PROVIDERS.map((p) => (
                    <td key={p.id}>
                      <input
                        className="input"
                        value={s.models[p.id][r.id]}
                        placeholder={p.id === 'chatgpt' ? 'Codex default' : 'CLI default'}
                        onChange={(e) => setModel(p.id, r.id, e.target.value)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="btn ghost" onClick={() => { setS({ ...s, models: structuredClone(DEFAULT_MODELS) }); setSaved('') }}>
          Reset to defaults
        </button>
      </section>

      <section className="card">
        <h3>Output and research</h3>
        <Field label="Default output folder">
          <div className="row">
            <button className="btn" onClick={pickOut}>Change…</button>
            <span className="path" title={s.outputDir}>{s.outputDir || 'Not set'}</span>
          </div>
        </Field>
        <Field label="Semantic Scholar API key (optional)" hint="A free key from semanticscholar.org raises the rate limit on literature searches. Without one, searches still work but may be slower.">
          <input className="input" type="password" autoComplete="off" value={s.semanticScholarApiKey} onChange={(e) => set('semanticScholarApiKey', e.target.value)} />
        </Field>
        <Toggle checked={s.usePlotting} onChange={(v) => set('usePlotting', v)} label="Generate plots by default" />
      </section>

      <section className="card">
        <h3>Effort</h3>
        <div className="row three">
          <Field label="Refinement rounds" hint="Review and revise cycles.">{num('maxReflections', 0, 10)}</Field>
          <Field label="Plot critic rounds" hint="Redraw attempts per figure.">{num('plottingCriticRounds', 0, 10)}</Field>
          <Field label="Parallel agents" hint="Calls run at once. Lower it if you hit limits.">{num('concurrency', 1, 16)}</Field>
        </div>
      </section>

      <section className="card">
        <h3>Tool locations</h3>
        <p className="hint">Leave empty to detect automatically.</p>
        <div className="row two">
          <Field label="LaTeX (tectonic) path">
            <input className="input" value={s.latexPath} onChange={(e) => set('latexPath', e.target.value)} placeholder="Auto-detect" />
          </Field>
          <Field label="Python path">
            <input className="input" value={s.pythonPath} onChange={(e) => set('pythonPath', e.target.value)} placeholder="Auto-detect" />
          </Field>
        </div>
      </section>

      <div className="footer-bar">
        <button className="btn primary" disabled={saved === 'saving'} onClick={save}>Save settings</button>
        {saved === 'saved' && <span className="ok-text">Saved</span>}
        {saved.startsWith('Could') && <span className="errtext">{saved}</span>}
        <span className="muted spacer">Version {version}</span>
      </div>
    </Page>
  )
}
