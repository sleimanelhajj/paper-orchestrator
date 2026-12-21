import type { Chapter, StudioApi } from '../../../shared/studio'

export function sameDraft(a: Chapter, b: Chapter): boolean {
  return a.id === b.id && a.projectId === b.projectId && a.title === b.title && a.body === b.body && a.reviewRunId===b.reviewRunId &&
    (a.sources === b.sources || JSON.stringify(a.sources) === JSON.stringify(b.sources))
}

export type Revision = Pick<Chapter, 'title' | 'body' | 'sources' | 'reviewRunId'>

// A tab switch can trigger an immediate save before the Thesis screen reads the project.
const pending = new Map<string, Promise<Chapter>>()
export async function waitForChapters(project: string) {
  while (pending.has(project)) await pending.get(project)
}

// Run local writes in order. In particular, edits made during generation
// must be on disk before the service takes a snapshot for a replacement.
export class ChapterWrites {
  private tail: Promise<void> = Promise.resolve()
  private last = new Map<string, Chapter>()

  constructor(private save: StudioApi['saveChapter']) {}
  remember(chapter: Chapter): void { this.last.set(chapter.id, chapter) }

  write(draft: Chapter, revision?: Revision): Promise<Chapter> {
    const next = this.tail.then(async () => {
      let stored = this.last.get(draft.id)
      const input = { ...draft, title: draft.title.trim() || 'Untitled chapter', updatedAt: stored?.updatedAt ?? draft.updatedAt }
      if (!stored || !sameDraft(stored, input)) {
        stored = await this.save(input, false)
        this.remember(stored)
      }
      if (revision) {
        stored = await this.save({ ...stored, ...revision, title: revision.title.trim() || 'Untitled chapter' }, true)
        this.remember(stored)
      }
      return stored
    })
    pending.set(draft.projectId, next)
    const done = () => { if (pending.get(draft.projectId) === next) pending.delete(draft.projectId) }
    this.tail = next.then(done, done)
    return next
  }
}
