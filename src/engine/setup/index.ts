import { installPackage, installPlots, installTectonic, isFile, packages, plottingPython, type Progress } from './installers'
import { spawn } from 'child_process'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import type { Toolchain } from '../types'
import type { ToolCheck } from '../../shared/ipc'
import { callClaude } from '../llm/claude'
import { callCodex } from '../llm/codex'
import { cleanEnv, runProcess, type RunResult } from '../llm/proc'

export interface ToolOverrides {
  latexPath?: string
  pythonPath?: string
  /** App-managed folder for downloaded tools. */
  toolsDir: string
  /** A template that only builds with pdfLaTeX (e.g. AAAI's official style) asks for it here. */
  engine?: 'pdflatex'
}

async function exists(p: string | undefined | null): Promise<boolean> {
  if (!p) return false
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

async function run(cmd: string, args: string[], timeoutMs = 20000): Promise<RunResult | null> {
  try {
    return await runProcess({ cmd, args, env: cleanEnv(), timeoutMs })
  } catch {
    return null
  }
}

/** All matches of `where.exe name` (empty when not on PATH). */
async function whereAll(name: string): Promise<string[]> {
  const r = await run('where.exe', [name], 10000)
  if (!r || r.code !== 0) return []
  return r.stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const CLI_PREF = (p: string): number => (/\.exe$/i.test(p) ? 0 : /\.cmd$/i.test(p) ? 1 : 2)

/** Compares dotted version folder names ("2.1.352" > "2.1.99"); non-numeric parts sort last. */
export function compareVersionsDesc(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10))
  const pb = b.split(/[.-]/).map((x) => parseInt(x, 10))
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = Number.isNaN(pa[i]) || pa[i] === undefined ? -1 : pa[i]
    const y = Number.isNaN(pb[i]) || pb[i] === undefined ? -1 : pb[i]
    if (x !== y) return y - x
  }
  return 0
}

async function listDirs(dir: string): Promise<string[]> {
  try {
    return (await fs.readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name)
  } catch {
    return []
  }
}

/**
 * Claude Code bundled with the Claude desktop app:
 *   Store app:   %LOCALAPPDATA%\Claude-Data\<package>\claude-code\<version>\<build>\claude.exe
 *   Classic app: %APPDATA%\Claude\claude-code\<version>\[<build>\]claude.exe
 * Version folders change with every update, so pick the newest one that has claude.exe.
 */
export async function findDesktopClaude(local: string, appData: string): Promise<string | null> {
  const roots: string[] = [path.join(appData, 'Claude', 'claude-code'), path.join(local, 'Claude', 'claude-code')]
  for (const pkg of await listDirs(path.join(local, 'Claude-Data'))) roots.push(path.join(local, 'Claude-Data', pkg, 'claude-code'))
  const cands: { version: string; exe: string }[] = []
  for (const root of roots) {
    for (const version of await listDirs(root)) {
      const vdir = path.join(root, version)
      const direct = path.join(vdir, 'claude.exe')
      if (await exists(direct)) cands.push({ version, exe: direct })
      for (const build of await listDirs(vdir)) {
        const exe = path.join(vdir, build, 'claude.exe')
        if (await exists(exe)) cands.push({ version, exe })
      }
    }
  }
  cands.sort((a, b) => compareVersionsDesc(a.version, b.version))
  return cands[0]?.exe ?? null
}

/**
 * Codex CLI bundled with the OpenAI Codex desktop app (Microsoft Store package OpenAI.Codex):
 *   <InstallLocation>\app\resources\codex.exe
 * WindowsApps can't be listed, so ask PowerShell for the package's install folder.
 */
async function findDesktopCodex(local: string): Promise<string | null> {
  const classic = [path.join(local, 'Programs', 'Codex', 'resources', 'codex.exe'), path.join(local, 'Programs', 'codex', 'resources', 'codex.exe')]
  for (const p of classic) if (await exists(p)) return p
  if (process.platform !== 'win32') return null
  const r = await run(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', "Get-AppxPackage -Name 'OpenAI.Codex' | Sort-Object Version -Descending | Select-Object -First 1 -ExpandProperty InstallLocation"],
    20000
  )
  const loc = r?.code === 0 ? r.stdout.trim().split(/\r?\n/)[0]?.trim() : ''
  if (!loc) return null
  for (const p of [path.join(loc, 'app', 'resources', 'codex.exe'), path.join(loc, 'resources', 'codex.exe')]) if (await exists(p)) return p
  return null
}

export async function findCli(id: 'claude' | 'codex'): Promise<string | null> {
  const home = os.homedir()
  const appData = process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming')
  const local = process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local')
  const found = (await whereAll(id)).filter((p) => /\.(exe|cmd|bat)$/i.test(p)).sort((a, b) => CLI_PREF(a) - CLI_PREF(b))

  const known =
    id === 'claude'
      ? [
          path.join(home, '.local', 'bin', 'claude.exe'),
          path.join(appData, 'npm', 'claude.cmd'),
          path.join(local, 'Programs', 'claude', 'claude.exe'),
          path.join(home, '.claude', 'local', 'claude.exe')
        ]
      : [path.join(appData, 'npm', 'codex.cmd'), path.join(appData, 'npm', 'codex.exe'), path.join(home, '.local', 'bin', 'codex.exe')]
  const winget = path.join(local, 'Microsoft', 'WinGet')
  const executable = id + '.exe'
  known.push(path.join(winget, 'Links', executable))
  // A running Electron process does not receive later PATH changes. Portable
  // WinGet packages can also work without a generated link.
  const folder = path.join(winget, 'Packages')
  for (const dir of await listDirs(folder)) {
    if (!dir.toLowerCase().startsWith(packages[id].toLowerCase() + '_')) continue
    const root = path.join(folder, dir)
    known.push(path.join(root, executable))
    if (id === 'codex') known.push(path.join(root, 'codex-x86_64-pc-windows-msvc.exe'))
  }
  let first: string | null = null
  for (const p of new Set([...found, ...known])) {
    if (!await exists(p)) continue
    first ??= p
    if (await cliVersion(p)) return p
  }
  return (id === 'claude' ? await findDesktopClaude(local, appData) : await findDesktopCodex(local)) ?? first
}

async function cliVersion(cli: string): Promise<string | null> {
  const r = await run(cli, ['--version'])
  if (!r || r.code !== 0) return null
  return (r.stdout.trim() || r.stderr.trim()).split(/\r?\n/)[0] || null
}

/** Signed-in check that spends no usage. */
async function isSignedIn(id: 'claude' | 'codex', cli: string): Promise<boolean> {
  if (id === 'codex') {
    const r = await run(cli, ['login', 'status'])
    return !!r && r.code === 0
  }
  // `claude auth status` exits 0 when logged in, 1 if not (https://code.claude.com/docs/en/cli-reference)
  const r = await run(cli, ['auth', 'status'])
  if (r && (r.code === 0 || r.code === 1)) {
    if (r.code === 0) return true
    return false
  }
  // Older CLI without `auth status`: fall back to the credentials file.
  return exists(path.join(os.homedir(), '.claude', '.credentials.json'))
}

async function firstRunnable(paths: string[]): Promise<string | null> {
  for (const p of new Set(paths)) if (await isFile(p) && await cliVersion(p)) return p
  return null
}

type Latex = NonNullable<Toolchain['latex']>
async function texTools(o: ToolOverrides): Promise<{ latex: Latex | null; pdf: Latex | null; missingBib: boolean }> {
  const home = os.homedir()
  const local = process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local')
  const [tectonic, pdfs, bibs] = await Promise.all(['tectonic.exe','pdflatex.exe','bibtex.exe'].map(whereAll))
  const prefer = o.latexPath ?? ''
  const tectonicPaths = [
    ...(/tectonic/i.test(path.basename(prefer)) ? [prefer] : []),
    path.join(o.toolsDir, 'tectonic', 'tectonic.exe'), path.join(o.toolsDir, 'tectonic.exe'),
    ...tectonic, path.join(home, 'bin', 'tectonic.exe')
  ]
  const pdfPaths = [
    ...(/pdflatex/i.test(path.basename(prefer)) ? [prefer] : []),
    ...pdfs, path.join(local, 'Programs', 'MiKTeX', 'miktex', 'bin', 'x64', 'pdflatex.exe'),
    'C:\\Program Files\\MiKTeX\\miktex\\bin\\x64\\pdflatex.exe',
    'C:\\Program Files (x86)\\MiKTeX\\miktex\\bin\\pdflatex.exe'
  ]
  let missingBib = false
  const pdfPair = async (): Promise<Latex | null> => {
    for (const p of new Set(pdfPaths)) {
      if (!await isFile(p) || !await cliVersion(p)) continue
      const bibtex = await firstRunnable([path.join(path.dirname(p), 'bibtex.exe'), ...bibs])
      if (bibtex) return { kind: 'pdflatex', path: p, bibtex }
      missingBib = true
    }
    return null
  }
  const [t, pdf] = await Promise.all([firstRunnable(tectonicPaths), pdfPair()])
  const latex: Latex | null = o.engine === 'pdflatex' || pdf?.path === prefer || !t ? pdf : { kind: 'tectonic', path: t }
  return { latex, pdf, missingBib }
}

interface PyProbe { base: string | null; python: string | null }

async function pythonTools(o: ToolOverrides): Promise<PyProbe> {
  const local = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local')
  const programs = path.join(local, 'Programs', 'Python')
  const [dirs, aliases, launchers] = await Promise.all([listDirs(programs), whereAll('python.exe'), whereAll('py.exe')])
  const privateExe = plottingPython(o.toolsDir)
  const paths = [o.pythonPath, privateExe,
    ...aliases.filter(p => !/\\WindowsApps\\python\.exe$/i.test(p)),
    ...dirs.filter(d => /^Python3\d+$/i.test(d)).sort(compareVersionsDesc).map(d => path.join(programs, d, 'python.exe')),
    ...launchers]
  let base: string | null = null
  // Match the isolated interpreter used to draw plots. A global pip command may
  // target an unrelated interpreter, and user-site packages disappear with -I.
  const probe = [
    'import sys, json',
    'if sys.version_info < (3, 9): sys.exit(1)',
    'try:',
    ' import matplotlib.pyplot',
    ' ok = True',
    'except Exception:',
    ' ok = False',
    'print(json.dumps([sys.executable, ok]))'
  ].join('\n')
  for (const cmd of new Set(paths)) {
    if (!cmd) continue
    const launcher = /^py\.exe$/i.test(path.basename(cmd))
    if (!launcher && !await isFile(cmd)) continue
    const r = await run(cmd, [...(launcher ? ['-3'] : []), '-I', '-X', 'utf8', '-c', probe], 30000)
    if (r?.code !== 0) continue
    try {
      const [exe, plots] = JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1)!)
      if (typeof exe !== 'string' || !path.isAbsolute(exe)) continue
      if (plots === true) return { base: exe, python: exe }
      base ??= exe
    } catch { /* A launcher or unrelated shim did not identify itself as Python. */ }
  }
  return { base, python: null }
}

export async function detectToolchain(o: ToolOverrides): Promise<Toolchain> {
  const [{ latex }, { python }] = await Promise.all([texTools(o), pythonTools(o)])
  return { latex, python }
}

async function checkCli(id: 'claude' | 'codex'): Promise<ToolCheck> {
  const label = id === 'claude' ? 'Claude Code' : 'ChatGPT (Codex CLI)'
  const base = { id, label, installable: true, canSignIn: true } as const
  const cli = await findCli(id)
  if (!cli) return { ...base, state: 'missing', detail: 'Not installed.' }
  const version = await cliVersion(cli)
  if (!version) return { ...base, state: 'error', detail: 'Could not run ' + cli + '.' }
  const signed = await isSignedIn(id, cli)
  return signed ? { ...base, state: 'ok', detail: version + ' · ' + cli }
    : { ...base, state: 'not-signed-in', detail: version + ' installed. Sign in to connect your account.' }
}

async function checkTex(o: ToolOverrides): Promise<ToolCheck[]> {
  const { latex, pdf, missingBib } = await texTools(o)
  return [
    { id: 'latex', label: 'LaTeX + BibTeX', state: latex ? 'ok' : 'missing', installable: true, canSignIn: false,
      detail: latex ? latex.kind === 'tectonic' ? 'BibTeX is built into Tectonic · ' + latex.path : 'pdfLaTeX · ' + latex.bibtex
        : 'Install Tectonic to compile PDFs and process BibTeX references.' },
    { id: 'pdflatex', label: 'pdfLaTeX', state: pdf ? 'ok' : 'missing', installable: true, canSignIn: false,
      detail: pdf ? pdf.path + ' · ' + pdf.bibtex : missingBib ? 'pdfLaTeX was found without a working BibTeX. Install MiKTeX for both.'
        : 'Only required by certain templates, including AAAI. MiKTeX includes standalone BibTeX.' }
  ]
}

async function checkPython(o: ToolOverrides): Promise<ToolCheck> {
  const { python, base } = await pythonTools(o)
  return { id: 'python', label: 'Python + matplotlib', state: python ? 'ok' : 'missing', canSignIn: false, installable: true,
    detail: python || (base ? 'Python is installed. Set up matplotlib in a private environment for plots.' :
      'Install Python 3 and a private plotting environment for this app.') }
}

export async function checkTools(o: ToolOverrides): Promise<ToolCheck[]> {
  const [codex, claude, latex, python] = await Promise.all([checkCli('codex'), checkCli('claude'), checkTex(o), checkPython(o)])
  return [codex, claude, latex[0], python, latex[1]]
}

async function singleCheck(id: ToolCheck['id'], o: ToolOverrides): Promise<ToolCheck> {
  if (id === 'claude' || id === 'codex') return checkCli(id)
  if (id === 'python') return checkPython(o)
  return (await checkTex(o))[id === 'latex' ? 0 : 1]
}

let installing = false
export async function installTool(id: ToolCheck['id'], o: ToolOverrides, log: Progress): Promise<ToolCheck> {
  if (!['claude', 'codex', 'latex', 'pdflatex', 'python'].includes(id)) throw new Error('Unknown tool.')
  if (installing) throw new Error('Another installation is already running.')
  installing = true
  try {
    const before = await singleCheck(id, o)
    if (before.state === 'ok' || before.state === 'not-signed-in') return before
    try {
      if (id === 'latex') await installTectonic(o.toolsDir, log)
      else if (id === 'python') {
        let { base } = await pythonTools(o)
        if (!base) {
          await installPackage(id, o.toolsDir, log)
          base = (await pythonTools(o)).base
        }
        if (!base) throw new Error('Python was not detected after installation. Select python.exe in Settings and retry.')
        await installPlots(o.toolsDir, base, log)
      } else await installPackage(id, o.toolsDir, log)
      log('Checking ' + before.label + '…')
      const result = await singleCheck(id, o)
      if (result.state !== 'ok' && result.state !== 'not-signed-in')
        throw new Error('Setup could not verify ' + before.label + '. ' + result.detail + ' Restart the app and check again.')
      log(result.state === 'ok' ? before.label + ' is ready.' : before.label + ' installed. Sign in to continue.')
      return result
    } catch (error) {
      const detail = (error as Error).message || 'Installation failed. Check your connection and try again.'
      log('Install failed. ' + detail)
      return { ...before, state: 'error', detail }
    }
  } finally { installing = false }
}

/** Opens a visible console where the user signs in. */
export async function signIn(id: 'claude' | 'codex'): Promise<void> {
  if (id !== 'codex' && id !== 'claude') throw new Error('Unknown account provider.')
  const cli = await findCli(id)
  if (!cli) throw new Error(`${id} is not installed yet. Install it first.`)
  const inner = id === 'claude' ? `"${cli}" auth login` : `"${cli}" login`
  const line = `/d /c start "" cmd /s /k "${inner}"`
  const child = spawn('cmd.exe', [line], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true })
  child.unref()
}

export async function testConnection(id: 'claude' | 'codex', cliPath: string): Promise<{ ok: boolean; detail: string }> {
  const ac = new AbortController()
  const workDir = path.join(os.tmpdir(), 'paper-orchestrator-test')
  const call = { cliPath, model: '', workDir, signal: ac.signal, timeoutMs: 120000 }
  const req = { role: 'fast' as const, prompt: 'Reply with the single word OK.' }
  try {
    const out = id === 'claude' ? await callClaude(req, call) : await callCodex(req, call)
    return { ok: true, detail: 'Connected. Model replied: ' + out.trim().slice(0, 80) }
  } catch (e) {
    return { ok: false, detail: (e as Error).message }
  }
}
