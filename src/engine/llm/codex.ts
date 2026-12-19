import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { classifyError, ProviderAuthError } from './errors'
import { cleanEnv, runProcess, SpawnError } from './proc'
import type { CliCall } from './claude'
import type { LLMRequest } from '../types'

/** Flags verified against https://learn.chatgpt.com/docs/developer-commands?surface=cli (Codex CLI reference). */
export function buildCodexArgs(opts: { model: string; effort?: string; images: string[]; outFile: string; workDir: string }): string[] {
  const a = ['exec', '-s', 'read-only', '--skip-git-repo-check', '--color', 'never', '-C', opts.workDir]
  if (opts.model) a.push('-m', opts.model)
  // -c overrides a config.toml key for this call (a bare word is read as a string)
  if (opts.effort) a.push('-c', `model_reasoning_effort=${opts.effort}`)
  a.push('-o', opts.outFile)
  for (const img of opts.images) a.push('-i', img)
  // a flag after the images so a greedy -i value list can never swallow the prompt marker
  a.push('--ephemeral', '-')
  return a
}

export async function callCodex(req: LLMRequest, c: CliCall): Promise<string> {
  await fs.mkdir(c.workDir, { recursive: true })
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'po-codex-'))
  const outFile = path.join(tmp, 'last.txt')
  try {
    const images = (req.images ?? []).map((p) => path.resolve(p))
    const prompt = (req.system && req.system.trim() ? req.system.trim() + '\n\n---\n\n' : '') + req.prompt
    const args = buildCodexArgs({ model: c.model, effort: c.effort, images, outFile, workDir: c.workDir })
    let res
    try {
      res = await runProcess({
        cmd: c.cliPath,
        args,
        stdin: prompt,
        env: cleanEnv(),
        cwd: c.workDir,
        signal: c.signal,
        timeoutMs: c.timeoutMs
      })
    } catch (e) {
      if (e instanceof SpawnError && e.code === 'ENOENT') {
        throw new ProviderAuthError('Codex CLI was not found. Install it from Settings.')
      }
      throw e
    }
    let answer = ''
    try {
      answer = (await fs.readFile(outFile, 'utf8')).trim()
    } catch {
      /* no output file */
    }
    if (res.code !== 0 || !answer) {
      throw classifyError(`${res.stderr}\n${res.stdout}`.trim() || `codex exited with code ${res.code}`, 'ChatGPT')
    }
    return answer
  } finally {
    fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined)
  }
}
