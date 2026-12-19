import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { classifyError, ProviderAuthError } from './errors'
import { cleanEnv, runProcess, SpawnError } from './proc'
import type { LLMRequest } from '../types'

export interface CliCall {
  cliPath: string
  model: string
  /** Codex only: reasoning effort for this call (low | medium | high). */
  effort?: string
  workDir: string
  signal: AbortSignal
  timeoutMs?: number
}

/** Flags verified against https://code.claude.com/docs/en/cli-reference */
export function buildClaudeArgs(opts: {
  model: string
  hasImages: boolean
  imageDirs: string[]
  systemFile?: string
}): string[] {
  const a = ['-p', '--output-format', 'json', '--no-session-persistence', '--strict-mcp-config']
  if (opts.model) a.push('--model', opts.model)
  if (opts.systemFile) a.push('--system-prompt-file', opts.systemFile)
  if (opts.hasImages) {
    a.push('--tools', 'Read', '--allowedTools', 'Read', '--max-turns', '10')
    for (const d of opts.imageDirs) a.push('--add-dir', d)
  } else {
    a.push('--tools', '', '--max-turns', '1')
  }
  return a
}

export async function callClaude(req: LLMRequest, c: CliCall): Promise<string> {
  await fs.mkdir(c.workDir, { recursive: true })
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'po-claude-'))
  try {
    let systemFile: string | undefined
    if (req.system && req.system.trim()) {
      systemFile = path.join(tmp, 'system.txt')
      await fs.writeFile(systemFile, req.system, 'utf8')
    }
    const images = (req.images ?? []).map((p) => path.resolve(p))
    const imageDirs = [...new Set(images.map((p) => path.dirname(p)))]
    let prompt = req.prompt
    if (images.length) {
      prompt +=
        '\n\nImage files to look at (open each with the Read tool before answering):\n' +
        images.map((p) => '- ' + p).join('\n')
    }
    const args = buildClaudeArgs({ model: c.model, hasImages: images.length > 0, imageDirs, systemFile })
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
        throw new ProviderAuthError('Claude Code CLI was not found. Install it from Settings.')
      }
      throw e
    }
    return parseClaudeOutput(res.stdout, res.stderr, res.code)
  } finally {
    fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined)
  }
}

export function parseClaudeOutput(stdout: string, stderr: string, code: number | null): string {
  let obj: Record<string, unknown> | null = null
  const trimmed = stdout.trim()
  const tryObj = (s: string): void => {
    try {
      const v = JSON.parse(s)
      if (Array.isArray(v)) obj = (v.reverse().find((x) => x && x.type === 'result') as Record<string, unknown>) ?? null
      else if (v && typeof v === 'object') obj = v as Record<string, unknown>
    } catch {
      /* ignore */
    }
  }
  if (trimmed) {
    tryObj(trimmed)
    if (!obj) {
      const lines = trimmed.split(/\r?\n/).reverse()
      for (const l of lines) {
        tryObj(l)
        if (obj) break
      }
    }
  }
  if (obj) {
    const o = obj as Record<string, unknown>
    const result = typeof o.result === 'string' ? o.result : ''
    if (o.is_error === true || (typeof o.subtype === 'string' && o.subtype.startsWith('error') && !result)) {
      throw classifyError(result || String(o.subtype ?? '') + '\n' + stderr, 'Claude')
    }
    if (code === 0 || result) {
      if (!result.trim()) throw new Error('Claude returned an empty answer')
      return result
    }
  }
  throw classifyError(`${stderr}\n${stdout}`.trim() || `claude exited with code ${code}`, 'Claude')
}
