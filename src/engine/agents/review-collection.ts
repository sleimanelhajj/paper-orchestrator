import { join } from 'node:path'
import type { ReviewOptions } from '../../shared/ipc'
import { studyPapers, type EvidenceContext, type Study } from '../evidence'
import { throwIfCancelled } from '../types'
import { writeJSON } from '../util'
import type { ReviewCheckpoint } from './review-checkpoint'

/** Keep indices stable across concurrent reads, replacement batches and resumes.
 * Citation order is always the original ranking, never completion order. */
export async function collectPapers(
  options: ReviewOptions, reader: EvidenceContext, checkpoint: ReviewCheckpoint, stop?: AbortSignal
): Promise<Study[]> {
  const { log, signal, runDir } = reader
  const { state } = checkpoint
  const papers = [...state.plan!.local, ...state.selection!.picked]
  const usable = (study: Study): boolean => options.fullTextOnly ? study.evidence.label === 'Full text' :
    !!(study.evidence.file || study.paper.abstract.trim())
  const completed = (): Study[] => papers.slice(0, state.queued).flatMap((_, i) => checkpoint.saved(i) ?? [])
  const progress = (finished = false): void => {
    const studies = completed()
    const total = state.queued
    const retrieved = finished ? total : studies.length + papers.slice(0, total).filter((_, i) => checkpoint.restore(i)).length
    log.collection?.({ total, retrieved, completed: finished ? total : studies.length,
      usable: studies.filter(usable).length, closing: state.closing })
    if (finished) return
    const mayReplace = options.fullTextOnly && total < papers.length
    const waiting = (retrieved < total || mayReplace) && !state.closing
    const detail = retrieved + '/' + total + ' checked' + (total > options.maxSources ? ' · including replacements' : '')
    log.stage('retrieval', waiting ? 'running' : 'done', state.closing ? 'Collection ended early' : detail)
    if (retrieved) log.stage('reading', 'running', studies.length + '/' + (state.closing ? retrieved : total) + ' processed')
  }

  const collectionSignal = state.closing ? AbortSignal.abort() : stop
  let closeWrite: Promise<void> | undefined
  const close = (): void => {
    state.closing = true
    closeWrite = checkpoint.save()
    // Await the result in finally, including on cancellation during a reading.
    void closeWrite.catch(() => {})
  }
  if (stop?.aborted) close()
  else stop?.addEventListener('abort', close, { once: true })
  try {
    let start = 0
    while (true) {
      progress()
      await log.checkpoint?.()
      throwIfCancelled(signal)
      if (!state.draft && completed().length < state.queued) {
        const offset = start
        await studyPapers([], papers.slice(start, state.queued), !!options.downloadPdfs, {
          ...reader,
          review: {
            stop: collectionSignal,
            saved: i => checkpoint.saved(offset + i),
            restore: i => checkpoint.restore(offset + i),
            retrieved: async (i, item) => { await checkpoint.record(offset + i, item); progress() },
            complete: async (i, item, reused) => { await checkpoint.record(offset + i, item, reused); progress() }
          }
        })
      }
      throwIfCancelled(signal)
      if (!options.fullTextOnly || state.closing || state.queued >= papers.length) break
      const need = options.maxSources - completed().filter(usable).length
      if (need <= 0) break
      start = state.queued
      state.queued = Math.min(start + need, papers.length)
      await checkpoint.save()
      log.info('Trying additional relevant papers for complete text.')
    }
  } finally {
    stop?.removeEventListener('abort', close)
    await closeWrite
  }

  const results = completed()
  const studies = results.filter(usable)
  const skipped = papers.length - results.length
  if (skipped) log.count?.('excluded', skipped)
  if (state.closing) log.info('Continuing with collected papers. Skipped ' + skipped + ' remaining candidates.')
  if (!options.fullTextOnly && results.length !== studies.length) {
    log.count?.('excluded', results.length - studies.length)
  }
  if (options.fullTextOnly) {
    const incomplete = results.filter(s => s.evidence.label !== 'Full text')
    if (incomplete.length) {
      log.count?.('excluded', incomplete.length)
      log.warn('Full text required. Excluded ' + incomplete.length + ' incomplete sources. See excluded.json.')
      await writeJSON(join(runDir, 'excluded.json'), incomplete)
    }
  }
  progress(true)
  log.stage('retrieval', 'done', state.closing ? 'Collection ended early' : state.queued + ' checked')
  log.stage('reading', 'done', studies.length + ' usable sources')
  if (!studies.length) throw new Error(options.fullTextOnly
    ? 'No complete text was available. Add readable PDFs or clear the full-text requirement. See the run log for details.'
    : 'No selected paper had readable text or an abstract. Try a broader search or attach a PDF.')
  return studies
}
