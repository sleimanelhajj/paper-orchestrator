import { promises as fs } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { ProviderId } from '../shared/ipc'
import { helpRequest } from '../shared/help'
import { findCli } from '../engine/setup'
import { createLLMClient } from '../engine/llm'
import { loadSettings } from './settings'
import { friendlyError } from './runs-core'

let active: AbortController | undefined

export function cancelHelp(): void {
  active?.abort()
}

export async function askHelp(question: string, provider: ProviderId, screen?: string, history?: { question: string; answer: string }[]): Promise<string> {
  if (provider !== 'claude' && provider !== 'chatgpt') throw new Error('Choose a provider.')
  const request = helpRequest(question, screen, history)
  if (active) throw new Error('Another question is still in progress.')
  const ctl = new AbortController()
  active = ctl
  const timer = setTimeout(() => ctl.abort(), 120000)
  let dir: string | undefined
  try {
    const cli = provider === 'claude' ? 'claude' : 'codex'
    const path = await findCli(cli)
    if (!path) throw new Error('Open Setup and connect the selected provider, or use the offline guides.')
    const { models } = await loadSettings()
    dir = await fs.mkdtemp(join(tmpdir(), 'po-help-'))
    const llm = createLLMClient({ provider, models: models[provider], workDir: dir, signal: ctl.signal, cliPaths: { [cli]: path } })
    return await llm.complete(request)
  } catch (e) {
    if (ctl.signal.aborted) throw new Error('The request stopped. Try again or use the offline guides.')
    throw new Error(friendlyError(e).slice(0, 500))
  } finally {
    clearTimeout(timer)
    active = undefined
    if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}
