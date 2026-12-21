import { expect, it, vi } from 'vitest'
import { checkWriting, planWriting, polishWriting } from '../src/engine/writing'
import { thesisChapters } from '../src/shared/thesis'
import type { LLMClient, LLMRequest } from '../src/engine/types'
import type { Chapter } from '../src/shared/studio'

const signal = new AbortController().signal
const project = {id:'general', name:'Transit', memory:'Bus times', createdAt:10,
  paperFolders:[{path:'private/path',ids:['article'],skipped:0,problems:[],scannedAt:3}]}
const chapter:Chapter = {
  id:'a',projectId:'general',title:'Introduction',updatedAt:7,body:'Observed delays were 4 minutes [1].',
  sources:[{articleId:'article',location:'Page 1',text:'Four minutes late.'}],versions:[]
}
function ai(result:unknown) {
  const calls:LLMRequest[]=[]
  const llm:LLMClient={complete:vi.fn(),async completeJSON<T>(q:LLMRequest) {
    calls.push(q)
    return result as T
  }}
  return {calls,llm}
}
const draft = {chapters:thesisChapters.map(title=>({title,brief:'Describe the question for '+title}))}
const issue = {chapter:1,priority:'major',problem:'Missing route.',suggestion:'Specify the bus route.',quote:'Observed delays'}
const feedback = {summary:'The delays lack context.',issues:[issue]}

it('plans editable sections without disclosing local folder information', async ()=>{
  const {llm,calls} = ai(draft)
  expect(await planWriting(project,'thesis','Compare bus services',llm,signal)).toEqual(draft.chapters)
  expect(calls[0].role).toBe('planner')
  expect(calls[0].prompt).toContain('Bus times')
  expect(calls[0].prompt).not.toContain('private/path')
  const short = ai({chapters:draft.chapters.slice(0,3)})
  expect(await planWriting(project,'paper','Paper topic',short.llm,signal)).toHaveLength(3)
  await expect(planWriting(project,'thesis','Question',short.llm,signal)).rejects.toThrow('incomplete')
  const duplicate = ai({chapters:[draft.chapters[0],...draft.chapters]})
  await expect(planWriting(project,'paper','Question',duplicate.llm,signal)).rejects.toThrow('incomplete')
})

it('checks a thesis as a whole and maps only real passages and chapter IDs',async()=>{
  const {llm,calls} = ai({...feedback,issues:[issue,{...issue,chapter:7},{...issue,quote:'invented',priority:'minor'}]})
  const next = {...chapter,id:'b',title:'Results',body:'',sources:[]}
  const report = await checkWriting('Bus delays',[chapter,next],false,llm,signal)
  expect(report.issues).toHaveLength(3)
  expect(report.issues).toContainEqual(expect.objectContaining({chapterId:'b',local:true}))
  expect(report.issues).toContainEqual(expect.objectContaining({chapterId:'a',quote:issue.quote}))
  expect(report.issues.at(-1)!.quote).toBeUndefined()
  expect(report.passages).toBe(1)
  expect(report.sampled).toBe(false)
  expect(calls[0].role).toBe('critic')
  const prompt = JSON.parse(calls[0].prompt)
  expect(prompt.chapters[0].sources[0].text).toBe('Four minutes late.')
  expect(calls[0].prompt).not.toContain('articleId')
})

it('reports broken markers and explains when text was sampled',async()=>{
  const {llm,calls} = ai(feedback)
  const report = await checkWriting('Intro',[{...chapter,body:'Observed delays [1, 22]'+'x'.repeat(120000)+'Final sentence.'}],true,llm,signal)
  expect(report.sampled).toBe(true)
  expect(report.issues.some(row=>row.local && row.problem.includes('[22]'))).toBe(true)
  const excerpts:string[] = JSON.parse(calls[0].prompt).chapters[0].sections
  expect(excerpts).toHaveLength(3)
  expect(excerpts.join('')).toHaveLength(60000)
  expect(excerpts[2]).toContain('Final sentence.')
})

it('avoids reviewing empty text, honours stop and rejects malformed responses',async()=>{
  const {llm,calls} = ai({})
  await expect(checkWriting('Study',[{...chapter,body:''}],false,llm,signal)).rejects.toThrow('Write or import')
  await expect(checkWriting('Study',[chapter],true,llm,AbortSignal.abort())).rejects.toThrow()
  expect(calls).toHaveLength(0)
  await expect(checkWriting('Study',[chapter],true,llm,signal)).rejects.toThrow('incomplete')
  await expect(checkWriting('Study',[chapter],true,ai({...feedback,issues:[{...issue,chapter:99}]}).llm,signal)).rejects.toThrow('incomplete')
})

it('supports a wording pass without source documents and protects markers, numeric values, equations and headings',async()=>{
  const body = '## Methods\n\nAn observed delay was 3.2% [1, 2] for $v=x$.'
  const changed = body.replace('An observed delay was','The delay was')
  expect(await polishWriting(body,'',ai({body:changed}).llm,signal)).toBe(changed)
  for (const replaced of ['Methods','[1, 2]','3.2%','v=x']) {
    await expect(polishWriting(body,'',ai({body:changed.replace(replaced,'new')}).llm,signal)).rejects.toThrow('unchanged')
  }
})
