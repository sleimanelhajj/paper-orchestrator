/**
 * Runs a Python snippet in an isolated, non-interactive interpreter (used by the plotting agent).
 */
import { spawn } from 'child_process'
import { promises as fs } from 'fs'
import path from 'path'
import { randomBytes } from 'crypto'

export interface PythonResult {
  ok: boolean
  stdout: string
  stderr: string
}

const MAX_OUTPUT = 200_000

/**
 * Writes `code` to a temp .py file in `opts.cwd`, runs it with `python -I` (isolated mode) and the
 * Agg matplotlib backend, and returns its output. Never throws for Python errors: check `ok`.
 * Killed on timeout (default 120s) or when `opts.signal` aborts.
 */
export async function runPython(
  pythonPath: string,
  code: string,
  opts: { cwd: string; timeoutMs?: number; signal?: AbortSignal }
): Promise<PythonResult> {
  const timeoutMs = opts.timeoutMs ?? 120_000
  await fs.mkdir(opts.cwd, { recursive: true })
  const scriptPath = path.join(opts.cwd, `.po_tmp_${randomBytes(6).toString('hex')}.py`)
  await fs.writeFile(scriptPath, code, 'utf8')

  try {
    return await new Promise<PythonResult>((resolve) => {
      let stdout = ''
      let stderr = ''
      let settled = false
      let timedOut = false
      let aborted = false

      const child = spawn(pythonPath, ['-I', scriptPath], {
        cwd: opts.cwd,
        env: { ...process.env, MPLBACKEND: 'Agg', PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })

      const finish = (ok: boolean): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        opts.signal?.removeEventListener('abort', onAbort)
        if (timedOut) stderr += `\nTimed out after ${Math.round(timeoutMs / 1000)}s`
        if (aborted) stderr += '\nAborted'
        resolve({ ok: ok && !timedOut && !aborted, stdout, stderr })
      }
      const kill = (): void => {
        try {
          child.kill()
        } catch {
          /* already gone */
        }
      }
      const onAbort = (): void => {
        aborted = true
        kill()
      }
      const timer = setTimeout(() => {
        timedOut = true
        kill()
      }, timeoutMs)

      if (opts.signal) {
        if (opts.signal.aborted) onAbort()
        else opts.signal.addEventListener('abort', onAbort)
      }

      child.stdout.setEncoding('utf8').on('data', (d: string) => {
        if (stdout.length < MAX_OUTPUT) stdout += d
      })
      child.stderr.setEncoding('utf8').on('data', (d: string) => {
        if (stderr.length < MAX_OUTPUT) stderr += d
      })
      child.on('error', (err) => {
        stderr += `Failed to start Python (${pythonPath}): ${err.message}`
        finish(false)
      })
      child.on('close', (codeNum) => finish(codeNum === 0))
    })
  } finally {
    await fs.rm(scriptPath, { force: true }).catch(() => undefined)
  }
}
