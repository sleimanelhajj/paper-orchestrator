import { useEffect, useState } from 'react'
import { DEFAULT_MODELS, type AppSettings, type ProviderId, type Role } from '../../../shared/ipc'
import { useStore } from '../store'
import { Field, PathLine, Page, ProviderPicker, QueryMark, ROLE_INFO, Switch, roleColor } from './ui'

const ROLES: Role[] = ['planner', 'critic', 'writer', 'researcher', 'plotter', 'fast']
import { available, chooseProvider, PROVIDERS, providerStatus } from '../../../shared/providers'

export default function SettingsScreen(): JSX.Element {
  const { state, reloadSettings, recheck } = useStore()
  const [s, setS] = useState<AppSettings | null>(state.settings)
  const [version, setVersion] = useState('')
  const [saved, setSaved] = useState<'' | 'saving' | 'saved' | string>('')

  useEffect(() => {
    if (!s && state.settings) setS(state.settings)
  }, [state.settings, s])
  useEffect(() => {
    void window.api.appVersion().then(setVersion)
  }, [])

  if (!s) return <Page title="Settings"><section className="card card-pad muted">Loading…</section></Page>
  const set = <K extends keyof AppSettings>(k: K, v: AppSettings[K]): void => {
    setS({ ...s, [k]: v })
    setSaved('')
  }
  const setModel = (p: ProviderId, r: Role, v: string): void => {
    setS({ ...s, models: { ...s.models, [p]: { ...s.models[p], [r]: v } } })
    setSaved('')
  }
  const num = (k: 'maxReflections' | 'plottingCriticRounds' | 'concurrency', min: number, max: number, id: string): JSX.Element => (
    <input
      id={id}
      className="input num"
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
      if (s.latexPath !== state.settings?.latexPath || s.pythonPath !== state.settings?.pythonPath) {
        void recheck().catch(() => setSaved('Could not verify your tool paths. Select Check again in Setup.'))
      }
      setSaved('saved')
    } catch (e) {
      setSaved('Could not save: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  return (
    <Page title="Settings" lead="Which AI does which job, where papers go, and how hard the agents work.">
      <div className="set-grid">
        <section className="card set-card">
          <h2 className="section-title">Default provider</h2>
          <div style={{ maxWidth: 520 }}><ProviderPicker value={chooseProvider(state.tools, s.provider)} onChange={(v) => set('provider', v)} /></div>
          <p className="hint">ChatGPT is the default. Connect accounts in Setup. If only one is connected, the app selects it for new requests.</p>
        </section>

        <section className="card set-card">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
            <h2 className="section-title" style={{ margin: 0 }}>Models by role</h2>
            <button className="link" style={{ marginLeft: 'auto', fontSize: 13 }} onClick={() => { setS({ ...s, models: structuredClone(DEFAULT_MODELS) }); setSaved('') }}>
              Reset to recommended
            </button>
          </div>
          <p className="hint">
            Strong models do the thinking, quicker ones do the volume. If your ChatGPT account doesn't offer a model listed here, the closest one it does offer is used and the run log says so.
          </p>
          <table className="roles">
            <thead>
              <tr><th>Role</th>{PROVIDERS.map((p) => <th key={p.id}>{p.name}</th>)}</tr>
            </thead>
            <tbody>
              {ROLES.map((r) => (
                <tr key={r} style={{ ['--c' as string]: roleColor(r) }}>
                  <td>
                    <div className="role-name"><span className="role-mark" aria-hidden><QueryMark role={r} /></span>{ROLE_INFO[r].label}</div>
                    <div className="role-why">{ROLE_INFO[r].why}</div>
                  </td>
                  {PROVIDERS.map((p) => (
                    <td key={p.id}>
                      <input
                        className="input"
                        aria-label={`${p.name} model for ${ROLE_INFO[r].label}`}
                        disabled={!available(state.tools, p.id)}
                        title={providerStatus(state.tools, p.id)}
                        value={s.models[p.id][r]}
                        placeholder={p.id === 'chatgpt' ? 'Codex default' : 'Claude Code default'}
                        onChange={(e) => setModel(p.id, r, e.target.value)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card set-card">
          <h2 className="section-title">Papers and research</h2>
          <Field label="Default output folder">
            <PathLine path={s.outputDir} empty="Not set" onPick={() => void pickOut()} pickLabel="Change…" />
          </Field>
          <Field
            label="Semantic Scholar API key (optional)"
            htmlFor="set-s2"
            hint="A free key from semanticscholar.org raises the search rate limit. Searches work without one, just slower."
          >
            <input id="set-s2" className="input" type="password" autoComplete="off" value={s.semanticScholarApiKey} onChange={(e) => set('semanticScholarApiKey', e.target.value)} style={{ maxWidth: 420 }} />
          </Field>
          <Switch checked={s.usePlotting} onChange={(v) => set('usePlotting', v)} label="Draw plots by default" />
        </section>

        <section className="card set-card">
          <h2 className="section-title">Effort</h2>
          <div className="grid2" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            <Field label="Review rounds" hint="Review and revise cycles. Each costs several model calls." htmlFor="set-rr">{num('maxReflections', 0, 10, 'set-rr')}</Field>
            <Field label="Figure redraws" hint="Attempts per figure after review." htmlFor="set-pc">{num('plottingCriticRounds', 0, 10, 'set-pc')}</Field>
            <Field label="Agents at once" hint="Lower it if you hit plan limits." htmlFor="set-cc">{num('concurrency', 1, 10, 'set-cc')}</Field>
          </div>
        </section>

        <section className="card set-card">
          <h2 className="section-title">Tool locations</h2>
          <p className="hint" style={{ marginTop: -8 }}>Leave empty and the app finds them.</p>
          <div className="grid2">
            <Field label="LaTeX (tectonic or pdflatex)" htmlFor="set-tex">
              <input id="set-tex" className="input" value={s.latexPath} onChange={(e) => set('latexPath', e.target.value)} placeholder="Found automatically" />
            </Field>
            <Field label="Python" htmlFor="set-py">
              <input id="set-py" className="input" value={s.pythonPath} onChange={(e) => set('pythonPath', e.target.value)} placeholder="Found automatically" />
            </Field>
          </div>
        </section>
      </div>

      <div className="set-foot">
        <button className="btn primary" disabled={saved === 'saving'} onClick={() => void save()}>{saved === 'saving' ? 'Saving…' : 'Save settings'}</button>
        {saved === 'saved' && <span style={{ color: 'var(--ok)', fontWeight: 600 }}>Saved</span>}
        {saved.startsWith('Could') && <span style={{ color: 'var(--red)' }}>{saved}</span>}
        <span className="muted num" style={{ marginLeft: 'auto' }}>Version {version}</span>
      </div>
    </Page>
  )
}
