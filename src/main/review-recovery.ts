import { promises as fs } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import type { ReviewRequest, RunSummary } from '../shared/ipc'
import { validateReview } from '../engine/agents/review'

const invalid = 'This review cannot be resumed. The original folder or recovery data has changed.'
const outputs = new Set(['run.log', 'context.json', 'search.json', 'excluded.json', 'sources.json', 'evidence.json',
  'evidence.txt', 'references.bib', 'claims.json', 'review.md', 'review.docx', 'review.tex', 'review.html', 'papers'])

/** Recovery data belongs to this profile, never the shareable report folder. */
export function recoveryDir(profile: string, id: string): string {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) throw new Error(invalid)
  return join(profile, 'review-recovery', id)
}

export async function saveRequest(dir: string, summary: RunSummary, req: ReviewRequest): Promise<void> {
  const options = validateReview(req)
  const request: ReviewRequest = { ...options, kind: 'review', provider: req.provider, projectId: summary.projectId,
    skillIds: req.skillIds, outputDir: req.outputDir }
  await fs.mkdir(dir, { recursive: true })
  const canonical = await fs.realpath(summary.runDir)
  await fs.writeFile(join(dir, 'request.json'), JSON.stringify({ id: summary.runId, canonical, request }),
    { encoding: 'utf8', flag: 'wx', mode: 0o600 })
}

export async function restoreRequest(dir: string, summary: RunSummary): Promise<ReviewRequest> {
  if (!summary.resumable || summary.kind !== 'review' || !['failed', 'cancelled'].includes(summary.status)
    || !isAbsolute(summary.runDir)) throw new Error(invalid)
  const file = join(dir, 'request.json')
  if (!(await fs.lstat(dir)).isDirectory() || !(await fs.lstat(file)).isFile()) throw new Error(invalid)
  const { id, canonical, request } = JSON.parse(await fs.readFile(file, 'utf8'))
  if (id !== summary.runId || request?.kind !== 'review' || request.provider !== summary.provider ||
    request.projectId !== summary.projectId || !['claude', 'chatgpt'].includes(request.provider) ||
    (request.skillIds != null && (!Array.isArray(request.skillIds) || request.skillIds.some((s: unknown) => typeof s !== 'string'))) ||
    !isAbsolute(canonical) || resolve(await fs.realpath(summary.runDir)) !== resolve(canonical) ||
    !(await fs.lstat(summary.runDir)).isDirectory()) throw new Error(invalid)
  // A run folder may have been edited or shared since the last session.
  for (const name of await fs.readdir(summary.runDir)) {
    if (!outputs.has(name.toLowerCase())) continue
    const stat = await fs.lstat(join(summary.runDir, name))
    if (name.toLowerCase() === 'papers' ? !stat.isDirectory() : !stat.isFile() || stat.nlink > 1) throw new Error(invalid)
  }
  return { ...validateReview(request), kind: 'review', provider: request.provider, skillIds: request.skillIds,
    projectId: summary.projectId, outputDir: request.outputDir }
}

export async function discardRecovery(dir: string): Promise<void> {
  for (const name of await fs.readdir(dir).catch(() => [] as string[])) {
    if (!/^(?:request|\.review-(?:checkpoint|source-\d+))\.json(?:\.[a-f0-9-]+\.tmp)?$/i.test(name)) continue
    await fs.unlink(join(dir, name)).catch(() => {})
  }
  await fs.rmdir(dir).catch(() => {})
}
