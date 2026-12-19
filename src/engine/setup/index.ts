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
  for (const p of found) if (await exists(p)) return p
  const known =
    id === 'claude'
      ? [
          path.join(home, '.local', 'bin', 'claude.exe'),
          path.join(appData, 'npm', 'claude.cmd'),
          path.join(local, 'Programs', 'claude', 'claude.exe'),
          path.join(home, '.claude', 'local', 'claude.exe')
        ]
      : [path.join(appData, 'npm', 'codex.cmd'), path.join(appData, 'npm', 'codex.exe'), path.join(home, '.local', 'bin', 'codex.exe')]
  for (const p of known) if (await exists(p)) return p
  // Bundled with the Claude / Codex desktop apps (not on PATH).
  return id === 'claude' ? findDesktopClaude(local, appData) : findDesktopCodex(local)
}

async function cliVersion(cli: string): Promise<string | null> {
  const r = await run(cli, ['--version'])
  if (!r || r.code !== 0) return null
  return r.stdout.trim().split(/\r?\n/)[0] || null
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

async function findTectonic(o: ToolOverrides): Promise<string | null> {
  const cands: string[] = []
  if (o.latexPath) cands.push(o.latexPath)
  try {
    const walk = async (dir: string, depth: number): Promise<void> => {
      for (const e of await fs.readdir(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isFile() && e.name.toLowerCase() === 'tectonic.exe') cands.push(p)
        else if (e.isDirectory() && depth < 3) await walk(p, depth + 1)
      }
    }
    await walk(o.toolsDir, 0)
  } catch {
    /* no toolsDir yet */
  }
  cands.push(...(await whereAll('tectonic')), path.join(os.homedir(), 'bin', 'tectonic.exe'))
  for (const p of cands) if (/tectonic/i.test(path.basename(p)) && (await exists(p))) return p
  return null
}

async function findPdflatex(o: ToolOverrides): Promise<string | null> {
  const cands: string[] = []
  if (o.latexPath && /pdflatex|latexmk/i.test(path.basename(o.latexPath))) cands.push(o.latexPath)
  cands.push(...(await whereAll('pdflatex')))
  const local = process.env.LOCALAPPDATA ?? ''
  cands.push(
    path.join(local, 'Programs', 'MiKTeX', 'miktex', 'bin', 'x64', 'pdflatex.exe'),
    'C:\\Program Files\\MiKTeX\\miktex\\bin\\x64\\pdflatex.exe',
    'C:\\Program Files (x86)\\MiKTeX\\miktex\\bin\\pdflatex.exe'
  )
  for (const p of cands) if (await exists(p)) return p
  return null
}

async function findLatex(o: ToolOverrides): Promise<Toolchain['latex']> {
  if (o.engine === 'pdflatex') {
    const p = await findPdflatex(o)
    return p ? { kind: 'pdflatex', path: p } : null
  }
  // An explicit override that exists wins; otherwise prefer tectonic over pdflatex.
  if (o.latexPath && (await exists(o.latexPath))) {
    return { kind: /tectonic/i.test(path.basename(o.latexPath)) ? 'tectonic' : 'pdflatex', path: o.latexPath }
  }
  const t = await findTectonic(o)
  if (t) return { kind: 'tectonic', path: t }
  const p = await findPdflatex(o)
  if (p) return { kind: 'pdflatex', path: p }
  return null
}

async function findPython(o: ToolOverrides): Promise<string | null> {
  const cands: Array<{ cmd: string; pre: string[]; label: string }> = []
  if (o.pythonPath) cands.push({ cmd: o.pythonPath, pre: [], label: o.pythonPath })
  cands.push({ cmd: 'python', pre: [], label: 'python' }, { cmd: 'py', pre: ['-3'], label: 'py -3' })
  for (const c of cands) {
    const r = await run(c.cmd, [...c.pre, '-c', 'import sys, matplotlib; print(sys.executable)'])
    if (r && r.code === 0) {
      const exe = r.stdout.trim().split(/\r?\n/).pop()?.trim()
      if (exe) return exe
    }
  }
  return null
}

export async function detectToolchain(o: ToolOverrides): Promise<Toolchain> {
  const [latex, python] = await Promise.all([findLatex(o), findPython(o)])
  return { latex, python }
}

async function checkCli(id: 'claude' | 'codex'): Promise<ToolCheck> {
  const label = id === 'claude' ? 'Claude Code (Claude account)' : 'Codex CLI (ChatGPT account)'
  const base = { id, label, installable: true, canSignIn: true } as const
  const cli = await findCli(id)
  if (!cli) return { ...base, state: 'missing', detail: 'Not installed.' }
  const version = await cliVersion(cli)
  if (!version) return { ...base, state: 'error', detail: `Found ${cli} but it did not run.` }
  const signed = await isSignedIn(id, cli)
  if (!signed) return { ...base, state: 'not-signed-in', detail: `${version} installed. Not signed in.` }
  return { ...base, state: 'ok', detail: `${version} (${cli})` }
}

export async function checkTools(o: ToolOverrides): Promise<ToolCheck[]> {
  const [claude, codex, latex, python] = await Promise.all([checkCli('claude'), checkCli('codex'), findLatex(o), findPython(o)])
  return [
    claude,
    codex,
    latex
      ? { id: 'latex', label: 'LaTeX compiler', state: 'ok', detail: `${latex.kind}: ${latex.path}`, installable: true, canSignIn: false }
      : { id: 'latex', label: 'LaTeX compiler', state: 'missing', detail: 'No tectonic or pdflatex found. The app can download tectonic.', installable: true, canSignIn: false },
    python
      ? { id: 'python', label: 'Python + matplotlib (for figures)', state: 'ok', detail: python, installable: false, canSignIn: false }
      : {
          id: 'python',
          label: 'Python + matplotlib (for figures)',
          state: 'missing',
          detail: 'Optional, only for generated plots. Install Python from https://www.python.org/downloads/ then run: pip install matplotlib',
          installable: false,
          canSignIn: false
        }
  ]
}

/** Spawns a command and forwards each output line to log(). Resolves with the exit code. */
function streamCommand(cmd: string, args: string[], log: (m: string) => void, shell = false): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { windowsHide: true, shell, env: cleanEnv() })
    const pipe = (d: Buffer): void => {
      for (const line of d.toString('utf8').split(/\r?\n/)) if (line.trim()) log(line.trim())
    }
    child.stdout?.on('data', pipe)
    child.stderr?.on('data', pipe)
    child.on('error', (e) => {
      log('Error: ' + e.message)
      resolve(-1)
    })
    child.on('close', (c) => resolve(c ?? -1))
  })
}

async function installTectonic(o: ToolOverrides, log: (m: string) => void): Promise<void> {
  log('Looking up the latest tectonic release...')
  const rel = await fetch('https://api.github.com/repos/tectonic-typesetting/tectonic/releases/latest', {
    headers: { 'User-Agent': 'paper-orchestrator', Accept: 'application/vnd.github+json' }
  })
  if (!rel.ok) throw new Error(`GitHub releases lookup failed (HTTP ${rel.status}).`)
  const json = (await rel.json()) as { tag_name: string; assets: Array<{ name: string; browser_download_url: string }> }
  const asset = json.assets.find((a) => /x86_64-pc-windows-msvc\.zip$/i.test(a.name))
  if (!asset) throw new Error('No Windows build found in the latest tectonic release.')
  log(`Downloading ${asset.name} (${json.tag_name})...`)
  const res = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'paper-orchestrator' } })
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}).`)
  const dest = path.join(o.toolsDir, 'tectonic')
  await fs.mkdir(dest, { recursive: true })
  const zip = path.join(dest, asset.name)
  await fs.writeFile(zip, Buffer.from(await res.arrayBuffer()))
  log('Unpacking...')
  const ps = `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`
  const code = await streamCommand('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], log)
  await fs.rm(zip, { force: true })
  if (code !== 0) throw new Error('Could not unpack the tectonic archive.')
  log('tectonic installed.')
}

async function singleCheck(id: ToolCheck['id'], o: ToolOverrides): Promise<ToolCheck> {
  return (await checkTools(o)).find((c) => c.id === id)!
}

export async function installTool(id: ToolCheck['id'], o: ToolOverrides, log: (msg: string) => void): Promise<ToolCheck> {
  try {
    if (id === 'claude') {
      log('Running the official Claude Code installer (irm https://claude.ai/install.ps1 | iex)...')
      const code = await streamCommand(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', 'irm https://claude.ai/install.ps1 | iex'],
        log
      )
      if (code !== 0) log(`Installer exited with code ${code}.`)
    } else if (id === 'codex') {
      const npm = (await whereAll('npm')).find((p) => /\.cmd$/i.test(p)) ?? (await whereAll('npm'))[0]
      if (!npm) {
        const c = await singleCheck('codex', o)
        return { ...c, detail: 'npm was not found. Install Node.js from https://nodejs.org/ (LTS), then click Install again.' }
      }
      log('Running: npm install -g @openai/codex')
      const code = await streamCommand(`"${npm}"`, ['install', '-g', '@openai/codex'], log, true)
      if (code !== 0) log(`npm exited with code ${code}.`)
    } else if (id === 'latex') {
      await installTectonic(o, log)
    } else {
      const c = await singleCheck('python', o)
      return { ...c, installable: false, detail: 'Install Python 3 from https://www.python.org/downloads/ then run: pip install matplotlib' }
    }
  } catch (e) {
    log('Install failed: ' + (e as Error).message)
    const c = await singleCheck(id, o)
    return { ...c, state: c.state === 'ok' ? 'ok' : 'error', detail: 'Install failed: ' + (e as Error).message }
  }
  return singleCheck(id, o)
}

/** Opens a visible console where the user signs in. */
export async function signIn(id: 'claude' | 'codex'): Promise<void> {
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
