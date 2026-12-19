import { useEffect, useState } from 'react'
import VenuePicker from './VenuePicker'
import SourceControls from './SourceControls'
import type { ProviderId, SourceOptions } from '../../../shared/ipc'
import { useStore, setupReady } from '../store'
import { Field, Icon, Page, PathLine, ProviderPicker, Switch } from './ui'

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
  const [generate, setGenerate] = useState(false)
  const [sources, setSources] = useState<SourceOptions>({ downloadPdfs: true })
  const [idea, setIdea] = useState('')
  const [log, setLog] = useState('')
  const [template, setTemplate] = useState('')
  const [provider, setProvider] = useState<ProviderId | ''>('')
  const [outDir, setOutDir] = useState('')
  const [plots, setPlots] = useState<boolean | null>(null)
  const [cutoff, setCutoff] = useState(curMonth())
  const [skillIds, setSkillIds] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const prov: ProviderId = provider || settings?.provider || 'claude'
  const out = outDir || settings?.outputDir || ''
  const usePlots = plots ?? settings?.usePlotting ?? true
  const selected = state.templates.find(t => t.id === (template || 'cvpr2025')) ?? state.templates[0]
  const tpl = selected?.id ?? ''
  // skills default to the ones switched on in Skills; the chips change it for this paper only
  const chosen = skillIds ?? state.skills.filter((s) => s.enabled).map((s) => s.id)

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
    setLog(pick(list, ['log', 'experiment', 'result'], ['.md', '.txt'], i))
    if (!title) setTitle(p.split(/[\\/]/).filter(Boolean).pop() ?? '')
  }
  const chooseOut = async (): Promise<void> => {
    const p = await window.api.pickFolder('Choose where papers are saved')
    if (p) setOutDir(p)
  }
  const toggleSkill = (id: string): void => {
    setSkillIds(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id])
  }

  const providerOk = setupReady(state.tools, prov)
  const missing = [!title.trim() && 'a title', !dir && 'a materials folder', dir && !generate && !idea && 'an idea file', dir && !generate && !log && 'an experimental log'].filter(Boolean) as string[]
  const active = Object.values(state.runs).some(run => !run.done)
  const canStart = !active && missing.length === 0 && !!tpl && !!out && /^\d{4}-\d{2}$/.test(cutoff) && !busy

  const start = async (): Promise<void> => {
    setBusy(true)
    setErr('')
    try {
      const runId = await window.api.startRun({
        title: title.trim(),
        materialsDir: dir,
        generateMaterials: generate,
        ...sources,
        ideaFile: idea,
        experimentalLogFile: log,
        templateId: tpl,
        provider: prov,
        outputDir: out,
        usePlotting: usePlots,
        researchCutoff: cutoff,
        skillIds: chosen
      })
      dispatch({
        t: 'runStarted',
        runId,
        title: title.trim(),
        meta: {
          template: state.templates.find((t) => t.id === tpl)?.name ?? tpl,
          provider: prov,
          skills: state.skills.filter((s) => chosen.includes(s.id)).map((s) => s.name),
          outputDir: out
        }
      })
    } catch (e) {
      setErr(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page title="New paper" lead="Start from your research materials. The agents outline, research, draw figures, write and revise a LaTeX paper.">
      <div className="np">
        <section className="card" aria-label="Materials">
          <Field label="Paper title" hint="Also names the run folder." htmlFor="np-title">
            <input id="np-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sparse attention for long documents" />
          </Field>

          <Field label="Materials folder" hint={dir ? undefined : 'Choose your research folder. Add a figures subfolder to use your own images.'}>
            <PathLine path={dir} empty="No folder chosen" onPick={() => void chooseFolder()} pickLabel={dir ? 'Change…' : 'Choose folder…'} />
          </Field>

          <div>
            <label className="option-line">
              <input type="checkbox" id="np-generate" checked={generate} onChange={e => setGenerate(e.target.checked)} />
              Let the agent draft my idea and experimental log
            </label>
            {generate && <p className="hint option-detail">Your provider receives excerpts from up to 30 files in this folder. Keep sensitive files out. Both drafts are saved in the run folder. Missing results are flagged.</p>}
          </div>
          {dir && !generate && (
            <div className="grid2">
              <Field label="Idea file" htmlFor="np-idea">
                <select id="np-idea" className="input" value={idea} onChange={(e) => setIdea(e.target.value)}>
                  <option value="">Choose a file</option>
                  {files.map((f) => <option key={f}>{f}</option>)}
                </select>
              </Field>
              <Field label="Experimental log" htmlFor="np-log">
                <select id="np-log" className="input" value={log} onChange={(e) => setLog(e.target.value)}>
                  <option value="">Choose a file</option>
                  {files.map((f) => <option key={f}>{f}</option>)}
                </select>
              </Field>
            </div>
          )}

          <VenuePicker templates={state.templates} selected={selected} onChange={setTemplate} />
          <Field label="Literature cutoff" htmlFor="np-cut" hint="Papers newer than this month are left out.">
            <input id="np-cut" className="input num" type="month" value={cutoff} onChange={(e) => setCutoff(e.target.value)} />
          </Field>
          <Field label="Figures">
            <Switch checked={usePlots} onChange={setPlots} label="Draw plots from the experiment data" />
          </Field>
        </section>

        <section className="card" aria-label="How it is written">
          <Field label="Write with">
            <ProviderPicker value={prov} onChange={setProvider} />
            {state.tools && !providerOk && (
              <p className="hint" style={{ color: 'var(--warn)' }}>
                {prov === 'claude' ? 'Claude Code' : 'Codex'} or LaTeX isn't ready yet.{' '}
                <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>Open Setup</button>
              </p>
            )}
          </Field>

          <SourceControls value={sources} onChange={setSources} />
          <Field
            label="Skills for this paper"
            hint={state.skills.length ? 'Applied while sections are written and revised.' : undefined}
          >
            {state.skills.length === 0 ? (
              <p className="hint">
                No skills yet. <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'skills' })}>Upload one</button>, like a humanizer, to shape the writing style.
              </p>
            ) : (
              <div className="skillrow">
                {state.skills.map((s) => (
                  <button key={s.id} type="button" className="chip" aria-pressed={chosen.includes(s.id)} onClick={() => toggleSkill(s.id)} title={s.description || s.name}>
                    {chosen.includes(s.id) && <Icon name="check" />}
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </Field>

          <Field label="Save papers to">
            <PathLine path={out} empty="Set a default in Settings" onPick={() => void chooseOut()} pickLabel="Change…" />
          </Field>
        </section>
      </div>

      {err && <p className="alert" style={{ marginTop: 18 }}>{err}</p>}
      <div className="np-foot">
        <button className="btn primary big" disabled={!canStart} onClick={() => void start()}>
          {busy ? 'Starting…' : 'Start writing'}
        </button>
        {active && <span className="muted">A run is already in progress.</span>}
        {!active && !busy && missing.length > 0 && <span className="muted">Still needed: {missing.join(', ')}.</span>}
        {!active && !busy && missing.length === 0 && <span className="muted">Takes a while. You can leave it running and come back.</span>}
      </div>
    </Page>
  )
}
