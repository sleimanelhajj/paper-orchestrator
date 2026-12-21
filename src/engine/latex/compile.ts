/**
 * LaTeX compilation. Port of the compile logic of PaperOrchestra utils/pdf_utils.py
 * (Copyright 2026 Google LLC, Apache-2.0): upstream runs pdflatex -> bibtex -> pdflatex x2;
 * here tectonic (preferred, runs bibtex itself) or the same pdflatex chain is used.
 */
import { spawn } from 'child_process'
import { promises as fs } from 'fs'
import path from 'path'
import { inflateSync } from 'zlib'
import type { Toolchain } from '../types'

export interface CompileResult {
  ok: boolean
  pdfPath: string
  log: string
  errors: string[]
}

export interface CompileOptions {
  signal?: AbortSignal
  timeoutMs?: number
}

interface RunResult {
  code: number | null
  output: string
  timedOut: boolean
}

function run(cmd: string, args: string[], cwd: string, opts: CompileOptions): Promise<RunResult> {
  return new Promise((resolve) => {
    const env = { ...process.env }
    for (const v of ['TEXINPUTS', 'TEXMFHOME', 'TEXMF', 'TEXMFVAR', 'TEXMFCONFIG']) delete env[v]
    let output = ''
    let timedOut = false
    let child
    try {
      child = spawn(cmd, args, { cwd, env, windowsHide: true })
    } catch (e) {
      resolve({ code: null, output: `Failed to start ${cmd}: ${(e as Error).message}`, timedOut: false })
      return
    }
    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, opts.timeoutMs ?? 300_000)
    const onAbort = (): void => {
      child.kill()
    }
    opts.signal?.addEventListener('abort', onAbort)
    child.stdout?.on('data', (d) => (output += d.toString()))
    child.stderr?.on('data', (d) => (output += d.toString()))
    child.on('error', (e) => {
      output += `\nFailed to run ${cmd}: ${e.message}`
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      opts.signal?.removeEventListener('abort', onAbort)
      resolve({ code, output, timedOut })
    })
  })
}

/**
 * Pulls readable errors out of a TeX / tectonic / bibtex log:
 * "! ..." lines (with the following "l.<n>" line number), tectonic "error:" lines,
 * undefined citations/references, and missing files.
 */
export function extractLatexErrors(log: string): string[] {
  const errors: string[] = []
  const seen = new Set<string>()
  const add = (s: string): void => {
    const t = s.trim()
    if (t && !seen.has(t)) {
      seen.add(t)
      errors.push(t)
    }
  }
  const lines = log.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.startsWith('!')) {
      let msg = line
      for (let j = i + 1; j < Math.min(i + 8, lines.length); j++) {
        const m = lines[j].match(/^l\.(\d+)\s?(.*)$/)
        if (m) {
          msg += ` (line ${m[1]}${m[2] ? `: ${m[2]}` : ''})`
          break
        }
      }
      add(msg)
    } else if (/^error:/i.test(line)) {
      add(line)
    } else if (/Citation `[^']*' (on page \d+ )?undefined/.test(line)) {
      add(line)
    } else if (/Reference `[^']*' (on page \d+ )?undefined/.test(line)) {
      add(line)
    } else if (/^LaTeX Error:/.test(line) || /^Package \S+ Error:/.test(line)) {
      add(line)
    } else if (/^I couldn't open database file|^I found no \\(bibdata|citation)|^Warning--I didn't find a database entry/.test(line)) {
      add(line)
    }
  }
  return errors
}

/** Counts pages from "Output written on x.pdf (N pages" in a log, if present. */
export function pageCountFromLog(log: string): number | null {
  const m = log.match(/Output written on .*?\((\d+) pages?/)
  return m ? parseInt(m[1], 10) : null
}

/**
 * Counts pages of a PDF by counting `/Type /Page` objects (no dependency). Modern PDFs keep page objects
 * inside compressed object streams, so FlateDecode streams are inflated and scanned too.
 */
export async function countPdfPages(pdfPath: string): Promise<number | null> {
  try {
    const buf = await fs.readFile(pdfPath)
    const chunks: string[] = [buf.toString('latin1')]
    const raw = chunks[0]
    const re = /[^d]stream\r?\n/g
    let m: RegExpExecArray | null
    while ((m = re.exec(raw))) {
      const start = m.index + m[0].length
      const end = raw.indexOf('endstream', start)
      if (end < 0) break
      try {
        chunks.push(inflateSync(buf.subarray(start, end)).toString('latin1'))
      } catch {
        /* not a flate stream */
      }
      re.lastIndex = end
    }
    const all = chunks.join('\n')
    const n = (all.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length
    return n > 0 ? n : null
  } catch {
    return null
  }
}

async function readIfExists(p: string): Promise<string> {
  try {
    return await fs.readFile(p, 'utf8')
  } catch {
    return ''
  }
}

export async function compileLatex(texPath: string, toolchain: Toolchain, opts: CompileOptions = {}): Promise<CompileResult> {
  if (!toolchain.latex) {
    throw new Error('LaTeX not installed — use Setup to install it')
  }
  const cwd = path.dirname(texPath)
  const file = path.basename(texPath)
  const stem = file.replace(/\.tex$/i, '')
  const pdfPath = path.join(cwd, `${stem}.pdf`)
  await fs.rm(pdfPath, { force: true })

  const logs: string[] = []
  let timedOut = false
  const { kind, path: bin } = toolchain.latex

  if (kind === 'tectonic') {
    const r = await run(bin, ['-X', 'compile', file, '--keep-logs'], cwd, opts)
    logs.push(`$ tectonic -X compile ${file} --keep-logs\n${r.output}`)
    timedOut = r.timedOut
    const texLog = await readIfExists(path.join(cwd, `${stem}.log`))
    if (texLog) logs.push(texLog)
  } else {
    const steps: string[][] = [
      [bin, '-interaction=nonstopmode', file],
      ['bibtex', stem],
      [bin, '-interaction=nonstopmode', file],
      [bin, '-interaction=nonstopmode', file]
    ]
    // Respect an independently detected BibTeX, including TeX Live on PATH.
    const dir = path.dirname(bin)
    if (toolchain.latex.bibtex) steps[1][0] = toolchain.latex.bibtex
    else if (dir && dir !== '.') steps[1][0] = path.join(dir, process.platform === 'win32' ? 'bibtex.exe' : 'bibtex')
    for (const [cmd, ...args] of steps) {
      if (opts.signal?.aborted) break
      const r = await run(cmd, args, cwd, opts)
      logs.push(`$ ${path.basename(cmd)} ${args.join(' ')}\n${r.output}`)
      if (r.timedOut) {
        timedOut = true
        break
      }
    }
    const texLog = await readIfExists(path.join(cwd, `${stem}.log`))
    if (texLog) logs.push(texLog)
    const blg = await readIfExists(path.join(cwd, `${stem}.blg`))
    if (blg) logs.push(blg)
  }

  const log = logs.join('\n\n')
  const errors = extractLatexErrors(log)
  if (timedOut) errors.unshift(`LaTeX compilation timed out after ${Math.round((opts.timeoutMs ?? 300_000) / 1000)}s`)
  let pdfExists = false
  try {
    pdfExists = (await fs.stat(pdfPath)).size > 0
  } catch {
    pdfExists = false
  }
  const ok = pdfExists && !timedOut
  if (!ok && errors.length === 0) errors.push('No PDF was produced (see compile log)')
  return { ok, pdfPath, log, errors }
}
