import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BookOpen, Check, Download, FilePenLine, History, Plus, Save, Sparkles, Square, X } from 'lucide-react'
import { available, chooseProvider, providerStatus, PROVIDERS } from '../../../shared/providers'
import type { Chapter, StudioTurn } from '../../../shared/studio'
import { isReviewTitle, missingChapters } from '../../../shared/thesis'
import type { ProviderId } from '../../../shared/ipc'
import { useStore } from '../store'
import { errorMessage, useResearch } from '../research'
import { ChapterWrites, sameDraft, type Revision } from './writer-model'
import './writer.css'

const count = (text: string): number => text.match(/\S+/g)?.length ?? 0
const date = (ms: number): string => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const version = ({ title, body, sources, reviewRunId }: Chapter): Revision => ({ title, body, sources, reviewRunId })

function Sources({ items }: { items: Chapter['sources'] }): JSX.Element | null {
  const { articles } = useResearch()
  if (!items.length) return null
  return <details className="writer-sources">
    <summary><BookOpen/>Source passages ({items.length})</summary>
    {items.map((s, i) => <section key={i}>
      <b>[{i + 1}] {articles.find(a => a.id === s.articleId)?.title || 'Source unavailable'} · {s.location}</b>
      <p>{s.text}</p>
    </section>)}
  </details>
}

function Preview({ draft, revision, apply, close, disabled, mode, error }: {
  draft: Chapter; revision: Revision; apply(): void; close(): void; disabled: boolean
  mode: 'history' | 'proposal'; error: string
}): JSX.Element {
  const element = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = element.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const restoring = mode === 'history'
  return <dialog ref={element} className="writer-preview" aria-labelledby="writer-preview-title" onCancel={e => { e.preventDefault(); close() }}>
    <header><h2 id="writer-preview-title">{restoring ? 'Restore a version' : 'Review proposed draft'}</h2>
      <button className="desk-icon" aria-label="Close comparison" onClick={close}><X/></button></header>
    <div className="writer-diff">{[draft, revision].map((item, i) => <article key={i}>
      <small>{i ? restoring ? 'Saved version' : 'Proposed' : 'Current chapter'} · {count(item.body)} words</small>
      <h3>{item.title}</h3><p>{item.body || 'Empty chapter'}</p>
      <Sources items={item.sources}/>
    </article>)}</div>
    {error && <p role="alert" className="alert">{error}</p>}
    <footer><p>Your current draft will be saved in version history.</p><button className="btn" onClick={close}>Keep current</button>
      <button className="btn primary" disabled={disabled} onClick={apply}>{restoring ? 'Restore version' : 'Apply draft'}</button></footer>
  </dialog>
}

export default function Writer(): JSX.Element {
  const { project } = useResearch()
  return <ProjectWriter key={project.id}/>
}

function ProjectWriter(): JSX.Element {
  const { project, update } = useResearch()
  const { state, dispatch } = useStore()
  const [writes] = useState(() => new ChapterWrites((item, snapshot) => window.api.studio.saveChapter(item, snapshot)))
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [draft, setDraft] = useState<Chapter>()
  const latest = useRef<Chapter>()
  const submitted = useRef<Chapter>()
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [panel, setPanel] = useState<'draft' | 'history'>('draft')
  const [provider, setProvider] = useState<ProviderId>()
  const [prompts, setPrompts] = useState<Record<string, string>>({})
  const [asking, setAsking] = useState('')
  const [useReview, setUseReview] = useState(true)
  const [batch, setBatch] = useState('')
  const stopBatch = useRef(false)
  const linkedReview = chapters.find(c => c.reviewRunId && c.body.trim()) ?? chapters.find(c=>isReviewTitle(c.title) && c.body.trim())
  const [proposals, setProposals] = useState<Record<string, { base: Chapter; turn: StudioTurn }>>({})
  const [preview, setPreview] = useState<{ mode: 'history' | 'proposal'; revision: Revision }>()
  const title = useRef<HTMLInputElement>(null)
  const active = chapters.find(c => c.id === draft?.id)
  const dirty = !!draft && (!active || !sameDraft(active, draft))
  const selectedProvider = provider ?? chooseProvider(state.tools, state.settings?.provider)
  const prompt = draft ? prompts[draft.id] ?? '' : ''
  const proposal = draft && proposals[draft.id]
  const changed = draft && proposal && !sameDraft(draft, proposal.base)
  const assign = (chapter: Chapter): void => {
    latest.current = chapter
    setDraft(chapter)
  }

  useEffect(() => {
    let live = true
    void window.api.studio.chapters(project.id).then(list => {
      if (!live) return
      const valid = list.filter(item => item.projectId === project.id)
      valid.forEach(c => writes.remember(c))
      setChapters(valid)
      if (valid[0]) assign(valid[0])
    }).catch(e => {
      if (live) { setError(errorMessage(e)); setLoadFailed(true) }
    }).finally(() => { if (live) setLoading(false) })
    return () => {
      live = false
      stopBatch.current = true
      if (latest.current && latest.current !== submitted.current) void writes.write(latest.current).catch(() => {})
    }
  }, [project.id, writes])

  async function save(input: Chapter, revision?: Revision): Promise<Chapter> {
    submitted.current = input
    const saved = await writes.write(input, revision)
    setChapters(list => list.some(c => c.id === saved.id) ? list.map(c => c.id === saved.id ? saved : c) : [...list, saved])
    // A slow autosave response cannot replace later keystrokes.
    if (latest.current === input) assign(saved)
    return saved
  }

  useEffect(() => {
    if (!dirty || busy || !draft) return
    const timer = setTimeout(() => {
      setSaving(true)
      void save(draft).catch(e => setError(errorMessage(e))).finally(() => setSaving(false))
    }, 800)
    return () => clearTimeout(timer)
  }, [draft, busy, dirty])

  async function action(run: () => Promise<void>): Promise<void> {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { await run() } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }

  async function switchChapter(next?: Chapter): Promise<void> {
    if (draft) await save(draft)
    if (next) assign(next)
    else {
      const chapter = await save({ id: crypto.randomUUID(), projectId: project.id, title: 'Chapter ' + (chapters.length + 1),
        body: '', sources: [], versions: [], updatedAt: Date.now() })
      assign(chapter)
      requestAnimationFrame(() => title.current?.select())
    }
    setPanel('draft')
  }
  useLayoutEffect(() => {
    if (state.screen==='thesis' && dirty && draft && !busy) void save(draft).catch(e=>setError(errorMessage(e)))
  }, [state.screen])
  useEffect(() => {
    if (state.thesisRequest?.target !== 'writer' || loading || busy) return
    const request = state.thesisRequest
    dispatch({ t: 'fromThesis' })
    if (state.thesisRequest.projectId !== project.id || loadFailed) return
    if (request.chapterId && !request.reviewId) {
      const item=chapters.find(c=>c.id===request.chapterId)
      if(item && item.id!==draft?.id) void action(()=>switchChapter(item))
      return
    }
    if(asking || batch) { setError('Wait for the current draft or stop it before changing the outline.'); return }
    void action(async () => {
      const current = draft ? await save(draft) : undefined
      const all = chapters.map(c => c.id === current?.id ? current : c)
      let review = request.reviewId ? all.find(c=>c.id===request.chapterId) ?? all.find(c=>c.reviewRunId || isReviewTitle(c.title)) : undefined
      const incoming = request.reviewId ? await window.api.studio.reviewChapter(request.reviewId) : undefined
      if (incoming && review?.body.trim() && review.body !== incoming.body && !window.confirm(
        'Replace “'+review.title+'” with this review? Your current text will be saved in Versions.')) return
      if (incoming) {
        const ids = [...new Set(incoming.sources.map(s=>s.articleId))]
        await update({type:'share', ids, projectId:project.id})
      }
      const missing = missingChapters(all.map(c => c.title)).filter(t=>!(review || all.some(c=>c.reviewRunId)) || t!=='Literature review')
      let first: Chapter | undefined
      for (const heading of missing) {
        const item = await save({ id: crypto.randomUUID(), projectId: project.id, title: heading,
          body: '', sources: [], versions: [], updatedAt: 0 })
        all.push(item)
        if(heading==='Literature review') review=item
        first ??= item
      }
      if(incoming && review) {
        const inserted = await save(review, { title:review.title, body:incoming.body, sources:incoming.sources, reviewRunId:request.reviewId })
        assign(inserted); discard(inserted.id); setPanel('draft'); setUseReview(true)
        const notice='Review added with '+new Set(inserted.sources.map(s=>s.articleId)).size+' cited papers. '+
          (incoming.legacy?'Some older references need manual verification. ':'')
        setNotice(notice+'Other chapters can use this review as context.')
        if(request.propose) void draftFromReview(all, inserted, request.thesisTitle || project.name, notice)
        return
      }
      if (first) assign(first)
      setPanel('draft')
      setNotice(missing.length ? 'Added ' + missing.length + ' thesis ' + (missing.length === 1 ? 'chapter.' : 'chapters.') :
        'The suggested thesis chapters are already in this manuscript.')
    })
  }, [state.thesisRequest, project.id, loading, busy, loadFailed])

  async function draftFromReview(list: Chapter[], review: Chapter, thesis: string, notice: string) {
    const pending = list.filter(c=>c.id!==review.id && !c.body.trim() && /^(Introduction|Discussion|Conclusion)$/i.test(c.title))
    if(!pending.length) { setNotice(notice+'No empty Introduction, Discussion or Conclusion chapters need drafts.'); return }
    stopBatch.current=false
    let completed=0
    for(const item of pending) {
      if(stopBatch.current) break
      setBatch('Drafting '+item.title+' · '+(completed+1)+' of '+pending.length)
      const instruction='Write the '+item.title+' for the thesis “'+thesis+'”. Ground the argument in the review, compare relevant evidence and connect it to the thesis question. Discuss implications of prior work only where the student has not supplied findings. Avoid repeating the literature review or implying experiments were performed.'
      if (!await suggest(item,instruction,review)) break
      completed++
    }
    setBatch('')
    setNotice(notice+completed+' proposals ready. Choose a chapter marked Draft ready to compare. Methods and results need your own research.')
  }
  async function suggest(base: Chapter, instruction=prompt, context=useReview ? linkedReview : undefined): Promise<boolean> {
    if (!instruction.trim() || asking) return false
    setAsking(base.id); setError(''); setNotice('')
    try {
      const turn = await window.api.studio.ask({
        mode: 'draft', projectId: project.id, provider: selectedProvider, chapter: base.body,
        reviewChapterId: context && context.id!==base.id ? context.id : undefined,
        prompt: 'Chapter “' + base.title + '”. Return the complete revised chapter body only. ' + instruction.trim()
      })
      if (!turn.answer.trim() || turn.answer.length > 160000) throw new Error('No usable draft returned. Try requesting a shorter chapter.')
      setProposals(prev => ({ ...prev, [base.id]: { base, turn } }))
      return true
    } catch (e) { setError(errorMessage(e)); return false } finally { setAsking('') }
  }
  function discard(id: string): void {
    setProposals(previous => {
      const next = { ...previous }
      delete next[id]
      return next
    })
  }
  const blocked = busy || loading || loadFailed
  const totalWords = chapters.reduce((n, c) => n + count(c.id === draft?.id ? draft.body : c.body), 0)
  return <div className="page writer">
    {batch && <div className="card thesis-batch" role="status">{batch}
      <button className="btn sm" onClick={()=>{stopBatch.current=true;void window.api.studio.cancel(project.id)}}>Stop drafting</button></div>}
    <header className="writer-header"><div><h1>Writer</h1>
      <p>{chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'} · {totalWords.toLocaleString()} words in {project.name}</p></div>
      <button className="btn" disabled={!draft || blocked} onClick={() => void action(async () => {
        if (!draft) return
        await save(draft, version(draft))
        setNotice('Version saved.'); setPanel('history')
      })}><Save/>Save version</button>
      <button className="btn primary" disabled={!chapters.length || blocked} onClick={() => void action(async () => {
        if (draft) await save(draft)
        const file = await window.api.studio.exportChapters(project.id)
        if (file) setNotice('Saved ' + file)
      })}><Download/>Export manuscript</button>
    </header>
    {error && !preview && <p role="alert" className="alert">{error} <button className="link" onClick={() => setError('')}>Dismiss</button></p>}
    {notice && <p role="status" className="writer-feedback">{notice}</p>}
    <div className="writer-grid">
      <aside className="writer-outline">
        <header><h2>Outline</h2><button className="desk-icon" title="New chapter" aria-label="New chapter" disabled={blocked}
          onClick={() => void action(() => switchChapter())}><Plus/></button></header>
        <nav aria-label="Chapters">
          {chapters.map((chapter, i) => {
            const item = chapter.id === draft?.id ? draft : chapter
            return <button key={chapter.id} disabled={blocked} aria-current={chapter.id === draft?.id ? 'true' : undefined}
              onClick={() => { if (chapter.id !== draft?.id) void action(() => switchChapter(chapter))
                else { title.current?.focus(); title.current?.select() } }}>
              <small>{String(i + 1).padStart(2, '0')}</small>
              <span>{item.title || 'Untitled chapter'}<small>{count(item.body).toLocaleString()} words
                {asking === item.id ? ' · Drafting…' : proposals[item.id] ? ' · Draft ready' : ''}</small></span>
            </button>
          })}
        </nav>
        <button className="btn sm" disabled={blocked} onClick={() => void action(() => switchChapter())}><Plus/>Add chapter</button>
      </aside>
      {!draft ? <section className="writer-blank"><FilePenLine/><h2>{loading ? 'Loading manuscript…' : loadFailed ? 'Manuscript unavailable' : 'Start your manuscript'}</h2>
        {!blocked && <><p>Write one chapter at a time. Your edits save to this project automatically.</p>
          <button className="btn primary" onClick={() => void action(() => switchChapter())}><Plus/>Create first chapter</button></>}</section> :
        <div className="writer-main">
          <section className="writer-sheet">
            <header><span>{count(draft.body).toLocaleString()} words</span>
              <span role="status">{saving ? 'Saving…' : dirty ? 'Unsaved edits' : <><Check/>Saved</>}</span>
              <button className="btn sm" disabled={busy || !dirty} onClick={() => void action(async () => { await save(draft) })}>Save</button>
            </header>
            <input ref={title} disabled={busy} maxLength={220} value={draft.title} aria-label="Chapter title" placeholder="Chapter title"
              onChange={e => { assign({ ...draft, title: e.target.value }); setNotice('') }}/>
            <textarea key={draft.id} readOnly={busy} aria-label="Chapter text" maxLength={160000} placeholder="Write your chapter here…" value={draft.body}
              onChange={e => { assign({ ...draft, body: e.target.value }); setNotice('') }}
              onKeyDown={e => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault()
                  void action(async () => { await save(draft) })
                }
              }}/>
            <Sources items={draft.sources}/>
          </section>
          <section className="writer-tools">
            <header><button aria-pressed={panel === 'draft'} onClick={() => setPanel('draft')}><Sparkles/>Draft with AI</button>
              <button aria-pressed={panel === 'history'} onClick={() => setPanel('history')}><History/>Versions ({active?.versions.length ?? 0})</button></header>
            {panel === 'draft' ? <>
              {linkedReview && linkedReview.id!==draft.id && <label className="review-context">
                <input type="checkbox" checked={useReview} onChange={e=>setUseReview(e.target.checked)}/>
                Use “{linkedReview.title}” and its linked papers as AI context</label>}
              <textarea className="input" aria-label="Drafting instructions" value={prompt} maxLength={11500}
                placeholder="Describe the argument, evidence or revision you want to see."
                onChange={e => setPrompts({ ...prompts, [draft.id]: e.target.value })}/>
              <footer><select className="input" aria-label="AI provider" value={selectedProvider} disabled={!!asking}
                onChange={e => setProvider(e.target.value as ProviderId)}>
                {PROVIDERS.map(p => <option key={p.id} value={p.id} disabled={!available(state.tools, p.id)}
                  title={providerStatus(state.tools, p.id)}>{p.name}</option>)}</select>
                <span>{!available(state.tools, selectedProvider) ? providerStatus(state.tools, selectedProvider) : 'Review before applying'}</span>
                {asking === draft.id ? <button className="btn stop" onClick={() => void window.api.studio.cancel(project.id).catch(e => setError(errorMessage(e)))}><Square/>Stop</button> :
                  <button className="btn primary" disabled={busy || !!asking || !prompt.trim() || !available(state.tools, selectedProvider)}
                    onClick={() => void suggest(draft)}><Sparkles/>{proposal ? 'Draft again' : 'Propose draft'}</button>}
              </footer>
              {proposal && <div className="writer-suggestion"><p>{changed ? 'The chapter changed since this request. Draft again to include your edits.' : 'A draft is ready for comparison.'}</p>
                <button className="link" onClick={() => discard(draft.id)}>Discard</button>
                <button className="btn sm" onClick={() => setPreview({ mode: 'proposal', revision: {
                  title: proposal.base.title, body: proposal.turn.answer, sources: proposal.turn.sources
                } })}>Compare</button></div>}
            </> : <div className="writer-versions">
              <p>Save a version to keep a snapshot. The 30 most recent versions are available here.</p>
              {active?.versions.map((v, i) => <button key={v.savedAt + '-' + i} disabled={busy}
                onClick={() => setPreview({ mode: 'history', revision: version({ ...draft, ...v }) })}>
                <span><b>{v.title}</b><small>{date(v.savedAt)} · {count(v.body)} words</small></span>Compare</button>)}
            </div>}
          </section>
          {preview && <Preview draft={draft} mode={preview.mode} revision={preview.revision}
            close={() => { if (!busy) setPreview(undefined) }} disabled={busy || (preview.mode === 'proposal' && !!changed)}
            error={changed && preview.mode === 'proposal' ? 'Your current edits are newer than this proposal. Draft again to apply changes.' : error}
            apply={() => void action(async () => {
              const next = await save(draft, preview.revision)
              assign(next)
              if (preview.mode === 'proposal') discard(draft.id)
              setPreview(undefined)
              setNotice('Chapter updated. The previous draft is in version history.')
            })}/>}
        </div>}
    </div>
  </div>
}
