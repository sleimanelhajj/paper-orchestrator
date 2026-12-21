import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { checkedDetails, validKey, type ThesisAction, type ThesisState } from '../shared/thesis'
import { saveAtomic } from './research-cache'
import type { Passage } from '../shared/research'
import type { Chapter, NoteSource, StudioNote, StudioTurn, WritingCheck } from '../shared/studio'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const validText = (value: unknown, limit: number): value is string => typeof value === 'string' && value.length <= limit
const sourceId = (value: unknown): boolean => typeof value === 'string' && !!value.trim()

function passages(items: Passage[]): Passage[] {
  if (!Array.isArray(items) || items.some(p => !sourceId(p?.articleId) || typeof p.location !== 'string' ||
    typeof p.text !== 'string')) throw new Error('Choose valid source passages.')
  return items.map(({ articleId, location, text }) => ({ articleId, location, text }))
}

function noteSource(source: NoteSource): NoteSource {
  const { articleId, page, quote, rects } = source
  if (!sourceId(articleId) || (page !== undefined && (!Number.isSafeInteger(page) || page < 1)) ||
    (quote !== undefined && !validText(quote, 8000))) throw new Error('Check the source, page and quote (up to 8,000 characters).')
  if (rects && (!Array.isArray(rects) || rects.length > 250 || rects.some(r => !r ||
      ![r.x, r.y, r.width, r.height].every(n => Number.isFinite(n) && n >= 0 && n <= 1) ||
      r.width === 0 || r.height === 0 || r.x + r.width > 1.000001 || r.y + r.height > 1.000001))) {
    throw new Error('Choose up to 250 highlight rectangles inside the page.')
  }
  return { articleId, page, quote, rects: rects?.map(({ x, y, width, height }) => ({ x, y, width, height })) }
}

/** Serialize edits and reads so navigation/export sees all earlier saves.
 * Each chapter has its own atomic record, including its revision history. */
export class StudioStore {
  private pending = Promise.resolve()
  constructor(private root: string) {}

  private run<T>(projectId: string, fn: (dir: string) => Promise<T>): Promise<T> {
    const result = this.pending.then(async () => {
      if (projectId !== 'general' && (typeof projectId !== 'string' || !uuid.test(projectId))) throw new Error('Select a valid project.')
      const dir = join(this.root, projectId)
      await fs.mkdir(dir, { recursive: true })
      if (!(await fs.lstat(dir)).isDirectory()) throw new Error('Cannot use a linked project folder.')
      return fn(dir)
    })
    this.pending = result.then(() => {}, () => {})
    return result
  }

  private async read<T extends { id: string; projectId: string }>(file: string, projectId: string): Promise<T[]> {
    const stat = await fs.lstat(file).catch(e => {
      if (e.code !== 'ENOENT') throw e
    })
    if (!stat) return []
    if (!stat.isFile()) throw new Error('Cannot read a linked project file.')
    const data = JSON.parse(await fs.readFile(file, 'utf8'))
    if (!Array.isArray(data) || data.some(r => r?.projectId !== projectId || !sourceId(r.id))) {
      throw new Error('This project file is invalid. The original file is unchanged.')
    }
    return data
  }

  thesis(id: string, action?: ThesisAction, chosenFile?: string): Promise<ThesisState> {
    return this.run(id, async dir => {
      const file = join(dir, 'lau-thesis.json')
      const saved = (await this.read<ThesisState & { id: string; projectId: string }>(file, id))[0]
      const state: ThesisState = { checked: saved?.checked?.filter(validKey) ?? [] }
      if (saved?.details) state.details = checkedDetails(saved.details)
      const isDocx = (path: unknown): path is string => typeof path === 'string' && isAbsolute(path) && /\.docx$/i.test(path)
      if (isDocx(saved?.file)) state.file = saved.file
      if (!action) return state
      if (action.type === 'check' && validKey(action.key) && typeof action.checked === 'boolean') {
        state.checked = state.checked.filter(k => k !== action.key)
        if (action.checked) state.checked.push(action.key)
      } else if (action.type === 'details') {
        state.details = checkedDetails(action.details)
      } else if (action.type === 'link') {
        if (!isDocx(chosenFile) || !(await fs.lstat(chosenFile)).isFile())
          throw new Error('Choose an existing Word document (.docx).')
        state.file = chosenFile
      } else if (action.type === 'unlink') {
        delete state.file
      } else throw new Error('Unknown thesis action.')
      await saveAtomic(file, [{ ...state, id: 'lau', projectId: id }])
      return state
    })
  }

  thesisCheck(id: string, report?: WritingCheck): Promise<WritingCheck | undefined> {
    return this.run(id, async dir => {
      const file = join(dir, 'thesis-check.json')
      if (!report) return (await this.read<WritingCheck & {id:string; projectId:string}>(file,id))[0]
      await saveAtomic(file, [{...report, id:'check', projectId:id}])
      return report
    })
  }

  notes(id: string): Promise<StudioNote[]> {
    return this.run(id, dir => this.read<StudioNote>(join(dir, 'notes.json'), id))
  }

  saveNote(note: StudioNote): Promise<StudioNote> {
    return this.run(note.projectId, async dir => {
      const { projectId, body, kind } = note
      if (!validText(body, 50000) || !body.trim() || !Array.isArray(note.sources) || note.sources.length > 32 ||
        (note.id !== '' && !uuid.test(note.id)) || (kind !== undefined && !['finding', 'hypothesis', 'annotation', 'idea'].includes(kind))) {
        throw new Error('Enter a note up to 50,000 characters with at most 32 linked sources.')
      }
      const file = join(dir, 'notes.json')
      const notes = await this.read<StudioNote>(file, projectId)
      const id = note.id || randomUUID()
      const existing = notes.find(n => n.id === id)
      const now = Date.now()
      const item: StudioNote = { projectId, id, body, kind, sources: note.sources.map(noteSource),
        createdAt: existing?.createdAt ?? now, updatedAt: now }
      await saveAtomic(file, [item, ...notes.filter(n => n.id !== id)])
      return item
    })
  }

  deleteNote(projectId: string, id: string): Promise<void> {
    return this.run(projectId, async dir => {
      const file = join(dir, 'notes.json')
      const notes = await this.read<StudioNote>(file, projectId)
      if (!notes.some(n => n.id === id)) throw new Error('That note is unavailable in this project.')
      await saveAtomic(file, notes.filter(n => n.id !== id))
    })
  }

  turns(id: string): Promise<StudioTurn[]> {
    return this.run(id, dir => this.read<StudioTurn>(join(dir, 'turns.json'), id))
  }

  saveTurn(turn: StudioTurn): Promise<void> {
    return this.run(turn.projectId, async dir => {
      const { id, projectId, mode, prompt, answer, createdAt } = turn
      if (!sourceId(id) || !validText(answer, 160000) || !validText(prompt, 12000) ||
        !['selection', 'chat', 'contradictions', 'draft'].includes(mode) || !Number.isFinite(createdAt)) {
        throw new Error('The response exceeds the project limits or has invalid fields.')
      }
      const file = join(dir, 'turns.json')
      const turns = await this.read<StudioTurn>(file, projectId)
      if (turns.some(t => t.id === id)) throw new Error('This response is already saved.')
      await saveAtomic(file, [{ id, projectId, mode, prompt, answer, createdAt, sources: passages(turn.sources) }, ...turns])
    })
  }

  private async chapter(file: string, id: string): Promise<Chapter> {
    const items = await this.read<Chapter>(file, id)
    const item = items[0]
    if (items.length !== 1 || !uuid.test(item.id) || !Array.isArray(item.versions) || !Array.isArray(item.sources) ||
        typeof item.title !== 'string' || typeof item.body !== 'string' || !Number.isFinite(item.updatedAt)) {
      throw new Error('Could not load the saved chapter. Its file is unchanged.')
    }
    return item
  }

  chapters(id: string): Promise<Chapter[]> {
    return this.run(id, async dir => {
      const names = (await fs.readdir(dir)).filter(f => /^chapter-\d{8}-[\da-f-]+\.json$/i.test(f)).sort()
      const chapters: Chapter[] = []
      for (const name of names) chapters.push(await this.chapter(join(dir, name), id))
      return chapters
    })
  }

  saveChapter(chapter: Chapter, version: boolean): Promise<Chapter> {
    return this.run(chapter.projectId, async dir => {
      const { projectId, id, title, body } = chapter
      if (!uuid.test(id) || !validText(title, 220) || !title.trim() || !validText(body, 160000) || typeof version !== 'boolean') {
        throw new Error('Enter a chapter title up to 220 characters and text up to 160,000 characters.')
      }
      const names = (await fs.readdir(dir)).filter(f => /^chapter-\d{8}-[\da-f-]+\.json$/i.test(f)).sort()
      const filename = names.find(f => f.toLowerCase().endsWith('-' + id.toLowerCase() + '.json'))
      const order = Number(names.at(-1)?.split('-')[1] ?? 0) + 1
      const file = join(dir, filename ?? 'chapter-' + String(order).padStart(8, '0') + '-' + id + '.json')
      const current = filename ? await this.chapter(file, projectId) : undefined
      if (current && (current.id !== id || current.updatedAt !== chapter.updatedAt)) {
        throw new Error('Another edit was saved first. Copy your edits before reopening this chapter.')
      }
      const now = Math.max(Date.now(), (current?.updatedAt ?? 0) + 1)
      const versions = current?.versions ?? []
      if (version && current) {
        versions.unshift({ title: current.title, body: current.body, sources: current.sources, savedAt: now, reviewRunId: current.reviewRunId })
        if (versions.length > 30) versions.pop()
      }
      const saved: Chapter = { id, projectId, title, body, sources: passages(chapter.sources), updatedAt: now, versions }
      if (validText(chapter.brief, 3000) && chapter.brief.trim()) saved.brief = chapter.brief.trim()
      if (typeof chapter.reviewRunId==='string' && chapter.reviewRunId.length<=120) saved.reviewRunId=chapter.reviewRunId
      await saveAtomic(file, [saved])
      return saved
    })
  }
}
