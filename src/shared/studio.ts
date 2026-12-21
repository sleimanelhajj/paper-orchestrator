import type { ProviderId } from './ipc'
import type { ThesisAction, ThesisState } from './thesis'
import type { Passage } from './research'

export interface NoteSource {
  articleId: string
  page?: number
  quote?: string
  rects?: { x: number; y: number; width: number; height: number }[]
}
export interface StudioNote {
  kind?: 'finding' | 'hypothesis' | 'annotation' | 'idea'
  id: string
  projectId: string
  body: string
  sources: NoteSource[]
  createdAt: number
  updatedAt: number
}
export interface StudioQuery {
  reviewChapterId?: string
  projectId: string
  prompt: string
  provider?: ProviderId
  selection?: NoteSource
  mode: 'selection' | 'chat' | 'contradictions' | 'draft'
  ids?: string[]
  chapter?: string
}
export interface StudioTurn {
  id: string
  projectId: string
  prompt: string
  mode: StudioQuery['mode']
  answer: string
  sources: Passage[]
  createdAt: number
}
export interface PlanItem { title: string; brief: string }
export type OutlineKind = 'thesis' | 'paper'
export interface WritingIssue {
  chapterId: string
  priority: 'major' | 'minor'
  problem: string
  suggestion: string
  quote?: string
  local?: boolean
}
export interface WritingCheck {
  title: string
  createdAt: number
  summary: string
  chapters: { id: string; title: string; updatedAt: number }[]
  issues: WritingIssue[]
  sampled: boolean
  passages: number
}
export interface Chapter {
  brief?: string
  reviewRunId?: string
  id: string
  projectId: string
  title: string
  body: string
  sources: Passage[]
  updatedAt: number
  versions: { title: string; body: string; sources: Passage[]; savedAt: number; reviewRunId?: string }[]
}
export interface StudioApi {
  plan(projectId: string, provider: ProviderId, kind: OutlineKind, topic: string): Promise<PlanItem[]>
  polish(projectId: string, provider: ProviderId, body: string, instruction: string): Promise<string>
  checkWriting(projectId: string, provider: ProviderId, chapterId?: string): Promise<WritingCheck>
  lastThesisCheck(projectId: string): Promise<WritingCheck | undefined>
  reviewChapter(runId: string): Promise<{ body: string; sources: Passage[]; legacy: boolean }>
  exportThesis(projectId: string): Promise<{ file: string; references: number; warnings: string[] } | null>
  thesis(projectId: string, action?: ThesisAction): Promise<ThesisState>
  pages(projectId: string, id: string): Promise<Passage[]>
  pdf(projectId: string, id: string): Promise<Uint8Array>
  notes(projectId: string): Promise<StudioNote[]>
  saveNote(note: StudioNote): Promise<StudioNote>
  deleteNote(projectId: string, id: string): Promise<void>
  ask(query: StudioQuery): Promise<StudioTurn>
  turns(projectId: string): Promise<StudioTurn[]>
  cancel(projectId: string): Promise<void>
  chapters(projectId: string): Promise<Chapter[]>
  saveChapter(chapter: Chapter, version: boolean): Promise<Chapter>
  exportChapters(projectId: string): Promise<string | null>
}
