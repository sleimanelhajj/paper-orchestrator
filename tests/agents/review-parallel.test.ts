import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { runReview } from '../../src/engine/agents/review'
import type { LLMRequest } from '../../src/engine/types'

function threeWorkers() {
  let count = 0
  let open!: () => void
  const gate = new Promise<void>(resolve => { open = resolve })
  return async () => {
    if (++count === 3) open()
    await gate
  }
}

it('coordinates two parallel teams, keeps the critic independent and renumbers after a supervisor veto', async () => {
  const runDir = await fs.mkdtemp(join(tmpdir(), 'supervised-'))
  const searchGate = threeWorkers(), specialistGate = threeWorkers()
  const terms = ['transport reliability','study comparisons','conflicting evidence']
  const quotes = ['The pilot measured bus arrivals.', 'The study measured train delays.']
  const papers = quotes.map((abstract,i) => ({
    title: i ? 'Rail timetable adherence' : 'Bus timetable trial', abstract, year: 2023,
    authors: ['Author ' + (i ? 'Green' : 'Blue')], venue: 'Transit', source: 's2' as const, citationCount: 1
  }))
  const search = vi.fn(async (_query:string) => ({papers}))
  const log = {info:vi.fn(), warn:vi.fn(), error:vi.fn(), stage:vi.fn(), agent:vi.fn()}
  const draft = {sections:[{heading:'Observations',paragraphs:[
    { text:'The pilot applied to every city.',sources:[1],support:[{source:1,quote:quotes[0]}] },
    { text:'The rail study considered train delays.',sources:[2],support:[{source:2,quote:quotes[1]}] }
  ]}]}
  const requests:LLMRequest[]=[]
  const respond = async (req:LLMRequest) => {
    requests.push(req)
    const data=JSON.parse(req.prompt)
    if (data.supervisor==='brief') return {brief:'Compare trial scope.'}
    if (req.label?.startsWith('Search · ')) {
      const i=requests.filter(r=>r.label?.startsWith('Search · ')).length-1
      await searchGate()
      return {queries:[terms[i]]}
    }
    if (req.label==='literature: filter results') return {selected:[1,2]}
    if (data.specialist) {
      await specialistGate()
      return {findings:[
        {text:'The study reported delays.',support:[{source:2,quote:quotes[1]}]},
        {text:'Invented finding',support:[{source:2,quote:quotes[0]}]}
      ]}
    }
    if (data.supervisor==='reconcile') return {direction:'Discuss context.',priorities:[2],checks:'Check generalizability.'}
    if (data.supervisor==='signoff') return {keep:[2],omit:[1]}
    if (req.role==='writer'||req.role==='critic') return draft
    throw Error('Unexpected task')
  }
  const llm={complete:vi.fn(),completeJSON:<T>(req:LLMRequest)=>respond(req) as Promise<T>}
  try {
    const html=await runReview({topic:'Compare transit systems',maxSources:10,indexes:['s2'],
      researchCutoff:'2024-12',thorough:false,downloadPdfs:false},
    {llm,log,signal:new AbortController().signal,runDir,search})
    const read=async (name:string)=>JSON.parse(await fs.readFile(join(runDir,name),'utf8'))
    expect(search.mock.calls.map(([term])=>term)).toEqual(terms)
    const payloads=requests.map(r=>JSON.parse(r.prompt))
    expect(payloads.filter(p=>p.specialist)).toHaveLength(3)
    for (const p of payloads.filter(p=>p.specialist)) {
      expect(p.brief).toEqual('Compare trial scope.')
      expect(p.reports).toBeUndefined()
    }
    const reconciliation=payloads.find(p=>p.supervisor==='reconcile')
    expect(reconciliation.reports).toHaveLength(3)
    expect(JSON.stringify(reconciliation)).not.toContain('Invented finding')
    const writer=payloads[requests.findIndex(r=>r.label==='Synthesize the literature')]
    expect(writer.guidance).toMatchObject({priorities:[2],direction:'Discuss context.',reports:reconciliation.reports})
    const critic=payloads[requests.findIndex(r=>r.label==='Check source coverage and revise')]
    expect(critic.checks).toBe('Check generalizability.')
    expect(critic.guidance).toBeUndefined()
    expect(critic.draft).toHaveLength(1)
    expect(payloads.at(-1).claims).toHaveLength(2)
    const report=await fs.readFile(html,'utf8')
    expect(report).not.toContain('applied to every city')
    expect((await read('claims.json'))[0].paragraphs).toEqual([{
      text:'The rail study considered train delays.',sources:[1],support:[{source:1,quote:quotes[1],location:'Abstract'}]
    }])
    expect((await read('sources.json'))[0].paper.title).toBe(papers[1].title)
    expect(await fs.readFile(join(runDir,'references.bib'),'utf8')).not.toContain(papers[0].title)
    expect((await read('review-team.json')).results).toMatchObject({cited:1,paragraphs:1,omitted:1})
  } finally {
    await fs.rm(runDir,{recursive:true,force:true})
  }
})
