import { expect, it, vi } from 'vitest'
import { writeThesisReview } from '../../src/engine/agents/thesis-synthesis'
import type { EvidenceContext } from '../../src/engine/evidence'
import type { LLMRequest } from '../../src/engine/types'
import type { ReviewCheckpoint } from '../../src/engine/agents/review-checkpoint'

const payload={topic:'Compare observational and repeated sampling studies.', format:'thesis', sources:Array.from({length:16},(_,n)=>({
  id:n+1,title:'Study '+n, passages:[{location:'Page '+(n+3),text:'Sampling was repeated at site '+(n+1)+' in several seasons.'}]
}))}
function setup() {
  const calls: LLMRequest[]=[]
  const options={failAt:-1,invalid:false}
  const checkpoint={state:{},save:vi.fn(async()=>{})} as unknown as ReviewCheckpoint
  const reader={signal:new AbortController().signal,log:{stage:vi.fn(),warn:vi.fn(),info:vi.fn()}, llm:{
    async completeJSON(req:LLMRequest) {
      calls.push(req)
      const q = JSON.parse(req.prompt)
      if(q.studies) return {plan: Array.from({length:q.sectionCount},(_,i)=>({heading:'Theme '+i,question:'Question '+i,ids:[i+1,999,-1]}))}
      if(q.sectionNumber===options.failAt && q.draft) throw new Error('Provider unavailable')
      const sources=q.sources.slice(0,2)
      const paragraphs=['study design','implications'].map(idea=>({
        text:'Consider '+idea+' for theme '+q.sectionNumber+'.', sources:sources.map((p:any)=>p.id),
        support:sources.map((p:any)=>({source:p.id, quote:options.invalid?'This quotation never appears.':p.passages[0].text}))
      }))
      return { sections:[{heading:q.section.heading,paragraphs}] }
    }
  }} as unknown as EvidenceContext
  const run=()=>writeThesisReview(payload,5,reader,checkpoint,'Cite the sources.')
  return {checkpoint,reader,options,calls,run}
}
it('plans and audits individual sections with original identifiers and an evidence-based closing argument',async()=>{
  const {calls,run,checkpoint}=setup()
  const result=await run()
  expect(result.sections).toHaveLength(5)
  expect(calls).toHaveLength(11)
  const plan=JSON.parse(calls[1].prompt).plan
  expect(new Set(plan.flatMap((p:any)=>p.ids))).toEqual(new Set(payload.sources.map(s=>s.id)))
  const audit=calls.filter(c=>c.role==='critic')
  expect(audit).toHaveLength(5)
  expect(JSON.parse(audit[0].prompt).draft[0].paragraphs[0].support[0].location).toMatch(/^Page /)
  const last=JSON.parse(calls[5].prompt)
  expect(last.adjacent[3].first).toContain('theme 4')
  expect(checkpoint.save).toHaveBeenCalledTimes(11)
  expect((await run()).sections).toEqual(result.sections)
  expect(calls).toHaveLength(11)
})
it('restores independently verified sections, rechecks saved quotes and recovers interrupted checks',async()=>{
  const {calls,run,options,checkpoint}=setup()
  options.failAt=4
  await expect(run()).rejects.toThrow('Provider unavailable')
  const stored=checkpoint.state.thesis!
  expect(stored.audited[0]).toBeTruthy()
  stored.audited[0].paragraphs[0].support[0].quote='This is an unverified replacement'
  calls.length=0; options.failAt=-1
  const result=await run()
  expect(result.sections).toHaveLength(5)
  expect(calls.every(c=>c.role==='critic')).toBe(true)
  expect(calls.some(c=>JSON.parse(c.prompt).sectionNumber===1)).toBe(true)
  expect(calls.some(c=>JSON.parse(c.prompt).sectionNumber===2)).toBe(false)
})
it('retries bad quotations and refuses unsupported sections',async()=>{
  const {run,options,calls}=setup()
  options.invalid=true
  await expect(run()).rejects.toThrow(/No verifiable paragraphs/)
  expect(calls).toHaveLength(3)
})
