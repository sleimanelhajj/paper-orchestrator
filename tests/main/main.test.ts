import { describe, it, expect } from 'vitest'
import { defaultSettings, deepMerge, settingsFromDisk, validateSettings } from '../../src/main/settings-core'
import { sanitizeTitle, runFolderName, uniqueName, markStaleRuns, friendlyError } from '../../src/main/runs-core'
import { parseTemplateMeta, templateDisplayName, templateInfo } from '../../src/main/templates-core'

describe('settings', () => {
  const d = defaultSettings('C:/Users/x/Documents')
  it('defaults', () => {
    expect(d.provider).toBe('chatgpt')
    expect(d.models.claude.planner).toBe('opus')
    expect(d.outputDir).toBe('C:/Users/x/Documents/Paper Orchestrator')
  })
  it('changes the legacy default once and honors choices saved after upgrading', () => {
    const legacy = { provider: 'claude', concurrency: 8 }
    expect(settingsFromDisk(legacy, d)).toMatchObject({ provider: 'chatgpt', concurrency: 8 })
    expect(settingsFromDisk({ ...legacy, providerChosen: true }, d).provider).toBe('claude')
    expect(validateSettings(legacy, d).provider).toBe('claude')
  })
  it('deep merges partial models', () => {
    const s = validateSettings({ models: { claude: { writer: 'haiku' } }, concurrency: 5 }, d)
    expect(s.models.claude.writer).toBe('haiku')
    expect(s.models.claude.planner).toBe('opus')
    expect(s.concurrency).toBe(5)
  })
  it('rejects bad values', () => {
    const s = validateSettings({ provider: 'x', concurrency: 'abc', maxReflections: 99, outputDir: '  ' }, d)
    expect(s.provider).toBe('chatgpt')
    expect(s.concurrency).toBe(3)
    expect(s.maxReflections).toBe(10)
    expect(s.outputDir).toBe(d.outputDir)
  })
  it('deepMerge does not mutate', () => {
    const a = { x: { y: 1 } }
    deepMerge(a, { x: { y: 2 } })
    expect(a.x.y).toBe(1)
  })
})

describe('run folders', () => {
  it('sanitizes', () => {
    expect(sanitizeTitle('A: b/c?*  d.')).toBe('A b c d')
    expect(sanitizeTitle('')).toBe('Untitled paper')
    expect(sanitizeTitle('CON')).toBe('CON paper')
    expect(sanitizeTitle('x'.repeat(100)).length).toBe(60)
  })
  it('names with timestamp', () => {
    expect(runFolderName('My Paper', new Date(2026, 11, 8, 9, 5))).toBe('2026-12-08 0905 My Paper')
  })
  it('makes unique', () => {
    const taken = new Set(['a', 'a (2)'])
    expect(uniqueName('a', (n) => taken.has(n))).toBe('a (3)')
    expect(uniqueName('b', (n) => taken.has(n))).toBe('b')
  })
  it('template names', () => {
    expect(templateDisplayName('cvpr2025')).toBe('CVPR 2025')
    expect(templateDisplayName('iclr2025')).toBe('ICLR 2025')
    expect(templateDisplayName('mine')).toBe('mine')
  })
})

describe('history', () => {
  it('marks stale running as failed', () => {
    const base = { title: 't', runDir: 'd', startedAt: 1 }
    const r = markStaleRuns([
      { ...base, runId: '1', status: 'running' },
      { ...base, runId: '2', status: 'done' }
    ])
    expect(r.changed).toBe(true)
    expect(r.runs.map((x) => x.status)).toEqual(['failed', 'done'])
    expect(markStaleRuns(r.runs).changed).toBe(false)
  })
  it('friendly errors', () => {
    expect(friendlyError(new Error('x'), 'auth')).toMatch(/not signed in/)
    expect(friendlyError(new Error('x'), 'limit')).toMatch(/limit/)
    expect(friendlyError(new Error('boom'))).toBe('boom')
  })
})

describe('template metadata', () => {
  it('labels a venue as conference or journal and keeps its field and summary', () => {
    const meta = parseTemplateMeta('{"name":"ISMB/ECCB 2027","kind":"conference","field":"Bioinformatics","summary":"7 pages"}')
    expect(templateInfo('ismb2027', true, meta)).toEqual({ id: 'ismb2027', builtIn: true, name: 'ISMB/ECCB 2027 (Conference)', kind: 'conference', field: 'Bioinformatics', summary: '7 pages' })
    expect(templateInfo('bioinformatics', true, parseTemplateMeta('{"name":"Bioinformatics (OUP)","kind":"journal"}')).name).toBe('Bioinformatics (OUP) (Journal)')
  })
  it('falls back to the folder name when template.json is missing or broken', () => {
    expect(templateInfo('cvpr2025', true, parseTemplateMeta(null)).name).toBe('CVPR 2025')
    expect(templateInfo('mine', false, parseTemplateMeta('{not json')).name).toBe('mine')
    expect(templateInfo('x', false, parseTemplateMeta('{"kind":"poster"}')).kind).toBeUndefined()
  })
})
