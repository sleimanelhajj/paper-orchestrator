import { useEffect, useState } from 'react'
import type { SkillImportKind, SkillInfo } from '../../../shared/ipc'
import { useStore } from '../store'
import { Icon, Page, Switch } from './ui'

const cleanErr = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export default function SkillsScreen(): JSX.Element {
  const { state, dispatch } = useStore()
  const skills = state.skills
  const [selected, setSelected] = useState<string | null>(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')

  const current: SkillInfo | undefined = skills.find((s) => s.id === selected) ?? skills[0]

  useEffect(() => {
    let live = true
    setPreview('')
    if (current) void window.api.readSkill(current.id).then((t) => live && setPreview(t)).catch(() => live && setPreview(''))
    return () => {
      live = false
    }
  }, [current?.id])

  const set = (list: SkillInfo[]): void => dispatch({ t: 'skills', skills: list })

  const upload = async (kind: SkillImportKind): Promise<void> => {
    setBusy(true)
    setErr('')
    setNote('')
    try {
      const added = await window.api.importSkill(kind)
      if (added) {
        set(await window.api.listSkills())
        setSelected(added.id)
        setNote(`Added “${added.name}”. It is on for new papers.`)
      }
    } catch (e) {
      setErr(cleanErr(e))
    } finally {
      setBusy(false)
    }
  }
  const toggle = async (s: SkillInfo, on: boolean): Promise<void> => set(await window.api.setSkillEnabled(s.id, on))
  const remove = async (s: SkillInfo): Promise<void> => {
    if (!window.confirm(`Remove the skill “${s.name}”? Its copy inside the app is deleted; your original file is not touched.`)) return
    set(await window.api.removeSkill(s.id))
    if (selected === s.id) setSelected(null)
  }

  return (
    <Page
      title="Skills"
      lead="Upload Claude skills, like an AI humanizer, to shape how your papers are written. Switched-on skills apply while sections are written and revised."
      actions={
        <>
          <button className="btn" disabled={busy} onClick={() => void upload('folder')}><Icon name="folder" />Upload folder…</button>
          <button className="btn primary" disabled={busy} onClick={() => void upload('file')}><Icon name="upload" />Upload file…</button>
        </>
      }
    >
      {err && <p className="alert" style={{ marginBottom: 16 }}>{err}</p>}
      {note && <p className="notice" style={{ marginBottom: 16 }}>{note}</p>}

      {skills.length === 0 ? (
        <section className="card empty">
          <h3>No skills yet</h3>
          <p>
            A skill is a set of writing instructions, usually a <code>SKILL.md</code> file. Upload a <code>SKILL.md</code>, any <code>.md</code> or <code>.txt</code>, a skill folder, or a <code>.zip</code> of one.
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button className="btn primary" disabled={busy} onClick={() => void upload('file')}><Icon name="upload" />Upload file…</button>
            <button className="btn" disabled={busy} onClick={() => void upload('folder')}><Icon name="folder" />Upload folder…</button>
          </div>
        </section>
      ) : (
        <div className="sk-grid">
          <section className="card" aria-label="Your skills">
            <div className="card-head">
              <h3>Your skills</h3>
              <span className="num">{skills.filter((s) => s.enabled).length} of {skills.length} on</span>
            </div>
            {skills.map((s) => (
              <div
                key={s.id}
                className={'sk' + (current?.id === s.id ? ' on' : '')}
                onClick={() => setSelected(s.id)}
                role="button"
                tabIndex={0}
                aria-pressed={current?.id === s.id}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSelected(s.id))}
              >
                <span onClick={(e) => e.stopPropagation()} style={{ paddingTop: 2 }}>
                  <Switch checked={s.enabled} onChange={(v) => void toggle(s, v)} label={`Use ${s.name} for new papers`} hideLabel />
                </span>
                <div style={{ minWidth: 0 }}>
                  <h4>{s.name}</h4>
                  {s.description && <p>{s.description}</p>}
                  <div className="meta num">
                    {s.files.length} {s.files.length === 1 ? 'file' : 'files'} · {Math.round(s.chars / 100) / 10}k characters{s.truncated ? ' · trimmed to fit' : ''}
                  </div>
                </div>
                <button className="btn ghost sm" onClick={(e) => (e.stopPropagation(), void remove(s))} aria-label={`Remove ${s.name}`}><Icon name="trash" /></button>
              </div>
            ))}
            <div className="sk-how">
              <span>Skills change the wording and style only. They can't change your LaTeX, citations or numbers.</span>
              <span>Scripts inside a skill are never run; only its text is used.</span>
            </div>
          </section>

          <section className="card sk-preview" aria-label="What the model sees">
            <div className="card-head">
              <h3>{current ? current.name : 'Preview'}</h3>
              <span>What the writer sees</span>
            </div>
            <pre>{preview || 'Loading…'}</pre>
          </section>
        </div>
      )}
    </Page>
  )
}
