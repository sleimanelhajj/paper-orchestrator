import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeEach, expect, it, vi } from 'vitest'
import { reduce, type AppState } from '../src/renderer/src/store'
import type { ReviewAgentId, ReviewAgentStatus, RunEvent } from '../src/shared/ipc'

let state: AppState
let localOnly = false
vi.mock('../src/renderer/src/store', async importOriginal => ({
  ...await importOriginal<typeof import('../src/renderer/src/store')>(),
  useStore: () => ({ state })
}))
vi.mock('../src/renderer/src/research', () => ({
  useResearch: () => ({ project: {id:'general'}, articles:[], workspace:{articles:[]} })
}))
vi.mock('../src/renderer/src/project-draft', () => ({
  useProjectField: (key:string, value:unknown) => [
    key==='review.sources' && localOnly ? {localOnly:true} : typeof value === 'function' ? value() : value, vi.fn()
  ]
}))
vi.stubGlobal('React', React)
vi.stubGlobal('document', { hidden: true })
const { default: RunView } = await import('../src/renderer/src/components/RunView')
const { default: ReviewScreen } = await import('../src/renderer/src/components/ReviewScreen')
const html = (component = RunView) => renderToStaticMarkup(React.createElement(component))
const runId = 'r'
const send = (e: RunEvent) => { state = reduce(state,{t:'event',e}) }
const assignment = (agent: ReviewAgentId, status: ReviewAgentStatus['status'], detail?:string) =>
  send({type:'reviewAgent',runId,agent,state:{status,detail}})
const call = (label:string,phase:'start'|'end') =>
  send({type:'llm',runId,phase,label,role:'researcher',model:'test-model'})
const start = {t:'runStarted', runId, title:'Topic',meta:{kind:'review',template:'Thesis',outputDir:'out'}} as const

beforeEach(() => {
  state = reduce({runs:{},seen:{},settings:{concurrency:3},skills:[],tools:null} as unknown as AppState,start)
  localOnly = false
})
afterAll(()=>vi.unstubAllGlobals())

it('explains the real call limit, including serial and local-only reviews', () => {
  expect(html(ReviewScreen)).toContain('Up to 3 AI calls can run in parallel')
  state.settings!.concurrency = 1
  localOnly = true
  const screen = html(ReviewScreen)
  expect(screen).toContain('AI calls run one at a time.')
  expect(screen).toContain('Web search is off.')
  expect(screen).not.toContain('Deep research')
})

it('shows independent assignments and only counts model calls that are actually running', () => {
  assignment('supervisor','done')
  assignment('search','skipped','Using local files')
  for (const id of ['methods','evidence','gaps'] as const) assignment(id,'running')
  call('Methods · design','start')
  call('Gaps · limitations','start')
  const first = html()
  expect(first).toContain('2 calls in parallel')
  expect(first.match(/data-status="running"/g)).toHaveLength(3)
  expect(first).toContain('Methods · design')
  expect(first).toContain('test-model')
  expect(first).toContain('Skipped')
  call('Methods · design','end')
  assignment('methods','fallback','No matching passage for <sample>')
  expect(html()).toContain('1 active call')
  expect(html()).toContain('<p>No matching passage for &lt;sample&gt;</p>')
  send({type:'progress',runId,metrics:{},paused:true})
  expect(html()).toContain('Paused · 1 active call')
  expect(html()).not.toContain('data-status="running"')
})

it('keeps fallback information on successful completion and hides stale work on cancellation or resume', () => {
  assignment('supervisor','running')
  state = reduce(state,{t:'stopping',runId})
  expect(html()).toContain('data-status="stopping"')
  assignment('supervisor','failed','Stopped')
  send({type:'done',runId,ok:false,error:'Run cancelled',runDir:'out'})
  expect(html()).toContain('data-status="stopped"')
  expect(html()).not.toContain('data-status="failed"')
  expect(html()).not.toContain('Open team log')
  send({type:'resumed',runId})
  assignment('readers','done','Resumed')
  state = reduce(state,start)
  expect(html()).not.toContain('data-status="stopped"')
  assignment('methods','fallback','Too little information')
  send({type:'done',runId,ok:true,reviewPath:'out/review.html',runDir:'out'})
  assignment('methods','running')
  const finished = html()
  expect(finished).toContain('Open team log')
  expect(finished).toContain('Open review')
  expect(finished).toContain('data-status="fallback"')
  expect(finished).not.toContain('data-status="running"')
})

it('keeps paper runs and older completions free of the team panel', () => {
  send({type:'done',runId,ok:true,runDir:'out',reviewPath:'out/review.html'})
  expect(html()).not.toContain('Review team')
  state = reduce(state,{...start,runId:'paper',meta:{...start.meta,kind:'paper'}})
  expect(html()).not.toContain('Review team')
  expect(html()).toContain('Agents at work')
})
