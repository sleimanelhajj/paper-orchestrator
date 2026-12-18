import { spawn, spawnSync } from 'child_process'

export interface RunResult {
  code: number | null
  stdout: string
  stderr: string
}

export class SpawnError extends Error {
  code?: string
}

export interface RunOptions {
  cmd: string
  args: string[]
  stdin?: string
  env?: NodeJS.ProcessEnv
  cwd?: string
  signal?: AbortSignal
  timeoutMs?: number
}

export function needsShell(cmd: string): boolean {
  return process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd)
}

/** Quote one argument for cmd.exe (used only for .cmd shims; args are kept simple by callers). */
export function quoteWin(arg: string): string {
  return '"' + arg.replace(/"/g, '""').replace(/%/g, '%%') + '"'
}

export function killTree(pid: number | undefined): void {
  if (!pid) return
  if (process.platform === 'win32') {
    try {
      spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true })
    } catch {
      /* ignore */
    }
  } else {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      /* ignore */
    }
  }
}

export function runProcess(o: RunOptions): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (o.signal?.aborted) return reject(new Error('aborted'))
    const shell = needsShell(o.cmd)
    const child = shell
      ? spawn(quoteWin(o.cmd) + ' ' + o.args.map(quoteWin).join(' '), [], {
          shell: true,
          cwd: o.cwd,
          env: o.env,
          windowsHide: true
        })
      : spawn(o.cmd, o.args, { cwd: o.cwd, env: o.env, windowsHide: true })
    let stdout = ''
    let stderr = ''
    let settled = false
    let timedOut = false
    const done = (fn: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      o.signal?.removeEventListener('abort', onAbort)
      fn()
    }
    const onAbort = (): void => {
      killTree(child.pid)
      done(() => reject(new Error('aborted')))
    }
    const timer = setTimeout(() => {
      timedOut = true
      killTree(child.pid)
    }, o.timeoutMs ?? 15 * 60 * 1000)
    o.signal?.addEventListener('abort', onAbort)
    child.stdout?.on('data', (d) => (stdout += d.toString('utf8')))
    child.stderr?.on('data', (d) => (stderr += d.toString('utf8')))
    child.on('error', (e: NodeJS.ErrnoException) => {
      const err = new SpawnError(e.message)
      err.code = e.code
      done(() => reject(err))
    })
    child.on('close', (code) => {
      done(() => {
        if (timedOut) reject(new Error('CLI call timed out'))
        else resolve({ code, stdout, stderr })
      })
    })
    child.stdin?.on('error', () => undefined)
    child.stdin?.end(o.stdin ?? '')
  })
}

/** Child env without API keys, so the CLIs use the user's subscription / ChatGPT sign-in. */
export function cleanEnv(base: NodeJS.ProcessEnv = process.env, extraRemove: string[] = []): NodeJS.ProcessEnv {
  const env = { ...base }
  const remove = new Set(['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', ...extraRemove])
  for (const k of Object.keys(env)) if (remove.has(k.toUpperCase())) delete env[k]
  return env
}
