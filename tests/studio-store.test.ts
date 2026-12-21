import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { StudioStore } from '../src/engine/studio-store'
import type { Chapter, StudioNote, StudioTurn } from '../src/shared/studio'
import { ChapterWrites, sameDraft, waitForChapters } from '../src/renderer/src/components/writer-model'

let dir: string
let store: StudioStore
const other = randomUUID()
const note: StudioNote = { projectId: 'general', id: '', body: 'Result', createdAt: 0, updatedAt: 0,
  kind: 'annotation', sources: [{ articleId: 'article', page: 1, quote: 'Evidence',
    rects: [{ x: 0.3, y: 0.2, width: 0.4, height: 0.1 }] }] }
const turn: StudioTurn = { id: randomUUID(), projectId: 'general', mode: 'draft', prompt: 'Explain',
  answer: 'One finding [1]', sources: [{ articleId: 'article', location: 'Page 1', text: 'Finding' }], createdAt: 100 }
const chapter = (title: string): Chapter => ({ projectId: 'general', id: randomUUID(), title, body: 'Original', versions: [],
  sources: turn.sources, updatedAt: 0 })

beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), 'po-studio-'))
  store = new StudioStore(dir)
})
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }) })

describe('project studio', () => {
  it('checks the latest typed text on navigation and saves thesis feedback only in its project', async () => {
    const writes = new ChapterWrites((item,version)=>store.saveChapter(item,version))
    const original = chapter('Introduction')
    const changed = {...original,body:'Just typed this',brief:'Outline guidance'}
    const saves = [writes.write(original),writes.write(changed)]
    await waitForChapters('general')
    const [current] = await store.chapters('general')
    expect(current).toMatchObject({body:changed.body,brief:changed.brief})
    await Promise.all(saves)
    const report = {title:'Research',createdAt:100,summary:'Check the scope.',issues:[],sampled:false,passages:0,
      chapters:[{id:current.id,title:current.title,updatedAt:current.updatedAt}]}
    await store.thesisCheck('general',report)
    const again = new StudioStore(dir)
    expect(await again.thesisCheck('general')).toMatchObject(report)
    expect(await again.thesisCheck(other)).toBeUndefined()
  })

  it('keeps LAU progress and linked documents per project across restarts without changing the original', async () => {
    const file = join(dir, 'My thesis.docx')
    await fs.writeFile(file, 'unchanged')
    await store.thesis('general', { type: 'link' }, file)
    await Promise.all(['title', 'abstract', 'title'].map(key =>
      store.thesis('general', { type: 'check', key: key as 'title' | 'abstract', checked: true })))
    expect(await store.thesis(other)).toEqual({ checked: [] })
    const again = new StudioStore(dir)
    const state = await again.thesis('general')
    expect(state.file).toBe(file)
    expect(state.checked.sort()).toEqual(['abstract', 'title'])
    await again.thesis('general', { type: 'check', key: 'title', checked: false })
    await expect(again.thesis('general', { type: 'link' }, join(dir, 'wrong.exe'))).rejects.toThrow(/Word document/)
    expect(await again.thesis('general', { type: 'unlink' })).toEqual({ checked: ['abstract'] })
    expect(await fs.readFile(file, 'utf8')).toBe('unchanged')
    await expect(again.thesis('../other')).rejects.toThrow(/valid project/)
  })
  it('serializes concurrent edits and preserves source highlights across reload', async () => {
    const [first, second] = await Promise.all([store.saveNote(note), store.saveNote({ ...note, body: 'Second' })])
    expect(first.id).not.toBe(second.id)
    const changed = await store.saveNote({ ...first, body: 'Revised', createdAt: -1 })
    expect(changed.createdAt).toBe(first.createdAt)
    expect(await new StudioStore(dir).notes('general')).toEqual([changed, second])
    expect(await store.notes(other)).toEqual([])
    await expect(store.deleteNote(other, first.id)).rejects.toThrow()
    await store.deleteNote('general', first.id)
    expect(await store.notes('general')).toEqual([second])
  })

  it('rejects invalid links, unsafe paths and oversized writes without clipping or clearing existing records', async () => {
    const saved = await store.saveNote(note)
    await expect(store.saveNote({ ...saved, body: 'x'.repeat(50001) })).rejects.toThrow()
    await expect(store.saveNote({ ...saved, sources: [{ articleId: 'p', quote: 'x'.repeat(8001) }] })).rejects.toThrow()
    await expect(store.saveNote({ ...saved, sources: [{ articleId: 'p', rects: [{ x: 0.8, width: 0.9, height: 1, y: 0 }] }] })).rejects.toThrow()
    await expect(store.saveNote({ ...saved, sources: Array(33).fill(note.sources[0]) })).rejects.toThrow()
    await expect(store.notes('../outside')).rejects.toThrow()
    expect(await store.notes('general')).toEqual([saved])
    await store.saveTurn(turn)
    await expect(store.saveTurn({ ...turn, id: randomUUID(), answer: 'x'.repeat(160001) })).rejects.toThrow()
    expect(await store.turns('general')).toEqual([turn])
    expect(await store.turns(other)).toEqual([])
  })

  it('saves chapter order, prevents stale updates, and preserves the latest 30 snapshots', async () => {
    const [first, second] = await Promise.all([store.saveChapter(chapter('A'), false), store.saveChapter(chapter('B'), false)])
    let item = first
    for (let i = 0; i < 32; i++) item = await store.saveChapter({ ...item, versions: [], body: String(i) }, true)
    expect(item.versions).toHaveLength(30)
    expect(item.versions.map(v => v.body)).toEqual(Array.from({ length: 30 }, (_, i) => String(30 - i)))
    await expect(store.saveChapter({ ...first, body: 'Stale' }, false)).rejects.toThrow(/Another edit/)
    await expect(store.saveChapter({ ...item, body: 'x'.repeat(160001) }, true)).rejects.toThrow()
    expect(await new StudioStore(dir).chapters('general')).toEqual([item, second])
    expect(await store.chapters(other)).toEqual([])
    const files = await fs.readdir(join(dir, 'general'))
    expect(files).toHaveLength(2)
  })

  it('preserves keystrokes during an in-flight save and snapshots the current draft before apply and restore', async () => {
    const writes = new ChapterWrites((chapter, version) => store.saveChapter(chapter, version))
    const base = chapter('Discussion')
    const edit = { ...base, body: 'Final user edits' }
    expect(sameDraft(edit, base)).toBe(false)
    const pending = writes.write(base)
    const result = await writes.write(edit, { title: 'Rewritten', body: 'Suggested', sources: [] })
    await pending
    expect(result.versions[0]).toMatchObject({ title: 'Discussion', body: 'Final user edits', sources: turn.sources })
    const restored = await writes.write(result, result.versions[0])
    expect(restored.versions[0].body).toBe('Suggested')
    expect(restored.body).toBe('Final user edits')
    expect(restored.sources).toEqual(turn.sources)
    expect((await store.chapters('general'))[0]).toEqual(restored)
  })

  it('refuses to replace unreadable saved notes on the next edit', async () => {
    await store.saveNote(note)
    const file = join(dir, 'general', 'notes.json')
    await fs.writeFile(file, 'damaged')
    await expect(store.saveNote(note)).rejects.toThrow()
    expect(await fs.readFile(file, 'utf8')).toBe('damaged')
  })
})
