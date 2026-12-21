import { available, chooseProvider } from '../../../shared/providers'
import { useState } from 'react'
import { useProjectField } from '../project-draft'
import { useResearch } from '../research'
import VenuePicker from './VenuePicker'
import SkillPicker, { useSkillSelection } from './SkillPicker'
import SourceControls from './SourceControls'
import type { ProviderId, SourceOptions } from '../../../shared/ipc'
import { useStore, setupReady } from '../store'
import { Field, Page, PathLine, ProviderPicker, Switch } from './ui'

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
  const { project } = useResearch()
  const settings = state.settings
  const [title, setTitle] = useProjectField('paper.title', '')
  const [dir, setDir] = useProjectField('paper.dir', '')
  const [files, setFiles] = useProjectField<string[]>('paper.files', [])
  const [generate, setGenerate] = useProjectField('paper.generate', false)
  const [sources, setSources] = useProjectField<SourceOptions>('paper.sources', { downloadPdfs: true })
  const [idea, setIdea] = useProjectField('paper.idea', '')
  const [log, setLog] = useProjectField('paper.log', '')
  const [template, setTemplate] = useProjectField('paper.template', '')
  const [provider, setProvider] = useProjectField<ProviderId | ''>('paper.provider', '')
  const [outDir, setOutDir] = useProjectField('paper.outDir', '')
  const [plots, setPlots] = useProjectField<boolean | null>('paper.plots', null)
  const [cutoff, setCutoff] = useProjectField('paper.cutoff', curMonth())
  const selection = useSkillSelection()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const prov = chooseProvider(state.tools, provider || settings?.provider)
  const out = outDir || settings?.outputDir || ''
  const usePlots = plots ?? settings?.usePlotting ?? true
  const selected = state.templates.find(t => t.id === (template || 'cvpr2025')) ?? state.templates[0]
  const tpl = selected?.id ?? ''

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

  const needsPdfLatex = selected?.engine === 'pdflatex' && !state.tools?.some(t => t.id === 'pdflatex' && t.state === 'ok')
  const providerOk = setupReady(state.tools, prov) && !needsPdfLatex
  const missing = [!title.trim() && 'a title', !dir && 'a materials folder', dir && !generate && !idea && 'an idea file', dir && !generate && !log && 'an experimental log'].filter(Boolean) as string[]
  const active = Object.values(state.runs).some(run => !run.done)
  const canStart = providerOk && !active && missing.length === 0 && !!tpl && !!out && /^\d{4}-\d{2}$/.test(cutoff) && !busy

  const start = async (): Promise<void> => {
    if (!canStart) return
    setBusy(true)
    setErr('')
    try {
      const runId = await window.api.startRun({
        projectId: project.id,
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
        skillIds: selection.ids
      })
      dispatch({
        t: 'runStarted',
        runId,
        title: title.trim(),
        meta: {
          projectId: project.id,
          template: state.templates.find((t) => t.id === tpl)?.name ?? tpl,
          provider: prov,
          skills: selection.names,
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
            {usePlots && state.tools?.some(t => t.id === 'python' && t.state !== 'ok') &&
              <p className="hint">For generated plots, install Python and matplotlib in{' '}
                <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>Setup</button>.</p>}
          </Field>
        </section>

        <section className="card" aria-label="How it is written">
          <Field label="Write with">
            <ProviderPicker value={prov} onChange={setProvider} />
            {state.tools && !providerOk && (
              <p className="hint" style={{ color: 'var(--warn)' }}>
                {needsPdfLatex ? 'This template requires pdfLaTeX and BibTeX. Install MiKTeX.' : available(state.tools, prov)
                  ? 'Install LaTeX and BibTeX to compile your paper.' : 'Connect an AI account to write your paper.'}{' '}
                <button className="link" onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>Open Setup</button>
              </p>
            )}
          </Field>

          <SourceControls value={sources} onChange={setSources} />
          <SkillPicker kind="paper" selection={selection} />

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
