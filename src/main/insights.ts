import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { analyzeSelection, rankPassages, validateSelection } from '../engine/insights'
import { findCli } from '../engine/setup'
import { createLLMClient } from '../engine/llm'
import { throwIfCancelled } from '../engine/types'
import type { Passage, ResearchQuery, ResearchResult } from '../shared/research'
import { getWorkspace, readPages, saveResult } from './research'
import { loadSettings } from './settings'
import { friendlyError } from './runs-core'

let active: AbortController | undefined

export function cancelResearch(): void {
  active?.abort()
}

export async function passages(id: string, claim: string): Promise<Passage[]> {
  if (typeof id !== 'string' || typeof claim !== 'string') throw new Error('Choose a claim and a source.')
  const article = (await getWorkspace()).articles.find(a => a.id === id)
  if (!article) return []
  const pages = (await readPages(id).catch(() => [])).filter(p => p.articleId === id && p.text.trim())
  if (!pages.length && article.abstract) pages.push({ articleId: id, location: 'Abstract', text: article.abstract })
  return rankPassages(pages, claim, 3)
}

export async function research(q: ResearchQuery): Promise<ResearchResult> {
  if (active) throw new Error('A research question is already in progress. Wait for it to finish before submitting another.')
  const ctl = new AbortController()
  active = ctl
  let dir: string | undefined
  try {
    const workspace = await getWorkspace()
    validateSelection(q, workspace)
    const { provider: preferred, models } = await loadSettings()
    const provider = q.provider ?? preferred
    if (provider !== 'chatgpt' && provider !== 'claude') throw new Error('Select a valid provider.')
    const cli = provider === 'claude' ? 'claude' : 'codex'
    const path = await findCli(cli)
    if (!path) throw new Error('Open Setup and connect your AI provider before starting analysis.')
    throwIfCancelled(ctl.signal)
    dir = await fs.mkdtemp(join(tmpdir(), 'po-research-'))
    const llm = createLLMClient({ provider, models: models[provider], workDir: dir, signal: ctl.signal, cliPaths: { [cli]: path } })
    const result = await analyzeSelection(q, workspace, readPages, llm, ctl.signal)
    throwIfCancelled(ctl.signal)
    await saveResult(result)
    return result
  } catch (e) {
    if (ctl.signal.aborted) throw new Error('Analysis stopped.')
    throw new Error(friendlyError(e).slice(0, 540))
  } finally {
    active = undefined
    if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}
