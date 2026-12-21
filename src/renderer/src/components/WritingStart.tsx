import { useState } from 'react'
import { ArrowRight, BookOpen, FilePlus2, ListOrdered, Sparkles, Square } from 'lucide-react'
import { available, chooseProvider } from '../../../shared/providers'
import { thesisChapters } from '../../../shared/thesis'
import type { OutlineKind, PlanItem } from '../../../shared/studio'
import { useStore } from '../store'
import { errorMessage, useResearch } from '../research'

export function WritingStart({ disabled, start, manual }: {
  disabled: boolean; start: (plan: PlanItem[], topic: string) => void; manual: () => void
}) {
  const { project } = useResearch()
  const { state, dispatch } = useStore()
  const provider = chooseProvider(state.tools,state.settings?.provider)
  const ready = available(state.tools,provider)
  const [kind, choose] = useState<OutlineKind>('thesis')
  const [topic, edit] = useState('')
  const [error, warn] = useState('')
  const [plan, propose] = useState<PlanItem[]>()
  const [planning, setPlanning] = useState(false)
  const busy = disabled || planning
  const request = async () => {
    warn(''); setPlanning(true)
    try { propose(await window.api.studio.plan(project.id,provider,kind,topic.trim())) }
    catch (e) { warn(errorMessage(e)) }
    finally { setPlanning(false) }
  }
  return <section className="writer-start card">
    <div className="writer-lead"><span><Sparkles/></span><div>
      <h2>{plan ? 'Review your outline' : 'What are you writing?'}</h2>
      <p>{plan ? 'Edit the headings before adding them. Each brief guides the AI and stays out of the export.' :
        'Plan your sections, draft one at a time and compare changes before you apply them.'}</p></div></div>
    {plan ? <>
      <ol>{plan.map((item,i)=><li key={i}>
        <input className="input" aria-label={'Heading '+(i+1)} maxLength={160} value={item.title} disabled={busy}
          onChange={e=>propose(plan.map((p,n)=>i===n ? {...p,title:e.target.value} : p))}/>
        <p>{item.brief}</p>
      </li>)}</ol>
      <div className="writer-line"><button className="btn" disabled={busy} onClick={()=>propose(undefined)}>Back to topic</button>
        <button className="btn primary" disabled={busy || plan.some(p=>!p.title.trim())}
          onClick={()=>start(plan,topic.trim())}>Use outline <ArrowRight/></button></div>
    </> : <>
      <div className="writer-kind" role="group" aria-label="Manuscript type">
        {(['thesis','paper'] as const).map(k=><button key={k} disabled={busy} aria-pressed={kind===k} onClick={()=>choose(k)}>
          {k==='thesis'?'Thesis':'Research paper'}</button>)}
      </div>
      <label>Topic or research question<textarea className="input" disabled={busy} value={topic} maxLength={2000}
        placeholder="What are you investigating? Include your audience, research question or approach." onChange={e=>edit(e.target.value)}/></label>
      <div className="writer-line">
        {ready ? <p>{provider==='chatgpt'?'ChatGPT':'Claude'} will use your topic and project notes to suggest {kind==='thesis'?'six chapter briefs.':'a section plan.'}</p> :
          <button className="link" onClick={()=>dispatch({t:'screen',screen:'setup'})}>Connect AI in Setup</button>}
        {planning ? <button className="btn stop" onClick={()=>void window.api.studio.cancel(project.id)}><Square/>Stop planning</button> :
          <button className="btn primary" disabled={!ready || busy || !topic.trim()} onClick={()=>void request()}><Sparkles/>Plan with AI</button>}
      </div>
      {error && <div role="alert" className="alert">{error}</div>}
      <div className="writer-alt">
        <button className="btn sm" disabled={busy} onClick={()=>start((kind==='thesis'?thesisChapters:
          ['Introduction','Related work','Methods','Results','Discussion','Conclusion']).map(title=>({title,brief:''})),topic.trim())}>
          <ListOrdered/>Use standard outline</button>
        <button className="btn sm" disabled={busy} onClick={manual}><FilePlus2/>Start blank</button>
        <button className="link" disabled={busy} onClick={()=>dispatch({t:'screen',screen:'thesis'})}><BookOpen/>Use a saved review</button>
      </div>
    </>}
  </section>
}
