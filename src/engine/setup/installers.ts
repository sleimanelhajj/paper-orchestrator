import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import { cleanEnv, runProcess } from '../llm/proc'

export type Progress = (message: string) => void
export const packages = {
  codex: 'OpenAI.Codex',
  claude: 'Anthropic.ClaudeCode',
  python: 'Python.Python.3.13',
  pdflatex: 'MiKTeX.MiKTeX'
} as const

export async function isFile(file: string): Promise<boolean> {
  try { return (await fs.stat(file)).isFile() } catch { return false }
}

export function packageArgs(id: keyof typeof packages): string[] {
  return ['install', '--id', packages[id], '--exact', '--source', 'winget',
    ...(id === 'python' ? ['--scope', 'user'] : []),
    '--silent', '--disable-interactivity', '--accept-source-agreements', '--accept-package-agreements']
}

async function invoke(cmd: string, args: string[], operation: string, cwd: string): Promise<void> {
  const result = await runProcess({ cmd, args, timeoutMs: 15 * 60 * 1000, cwd,
    env: cleanEnv(process.env, ['PYTHONPATH', 'PYTHONHOME', 'VIRTUAL_ENV', 'PIP_CONFIG_FILE']) })
  if (result.code === 0) return
  // Suppress terminal animation, escape sequences and any network credentials.
  const last = (result.stderr || result.stdout).replace(/\x1b\[[0-9;?]*[a-z]/gi, '').split(/[\r\n]/)
    .map(s => s.trim()).filter(s => s.length > 3).pop()?.replace(/https?:\/\/[^\s]+/gi, '[link]').slice(0,240)
  throw new Error(operation + ' failed (exit ' + result.code + '). ' + (last || 'Check the connection and try again.'))
}

export async function installPackage(id: keyof typeof packages, toolsDir: string, log: Progress): Promise<void> {
  const manager = join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps', 'winget.exe')
  // App execution aliases often deny stat() even when they run successfully.
  const version = process.env.LOCALAPPDATA && await runProcess({
    cmd: manager, args: ['--version'], timeoutMs: 15000, env: cleanEnv()
  }).catch(() => null)
  if (!version || version.code !== 0 || !/^v?\d+\./i.test(version.stdout.trim()))
    throw new Error('Windows Package Manager is unavailable. Install or update App Installer in Microsoft Store, then retry.')
  log('Installing ' + packages[id] + ' with Windows Package Manager. Approve any Windows prompts.')
  await fs.mkdir(toolsDir, { recursive: true })
  await invoke(manager, packageArgs(id), packages[id], toolsDir)
}

export const plottingPython = (root: string): string => join(root, 'figures', 'Scripts', 'python.exe')

/** Keep dependencies out of a researcher's global Python and project environments. */
export async function installPlots(root: string, base: string, log: Progress): Promise<void> {
  await fs.mkdir(root, { recursive: true })
  const python = plottingPython(root)
  if (python !== base) {
    log('Creating a Python environment for Paper Orchestrator…')
    await invoke(base, ['-I', '-m', 'venv', join(root, 'figures')], 'Creating the plotting environment', root)
  }
  log('Installing matplotlib and its dependencies in the plotting environment…')
  await invoke(python, ['-I', '-m', 'pip', '--isolated', 'install', '--disable-pip-version-check',
    '--no-input', '--only-binary=:all:', '--index-url', 'https://pypi.org/simple', 'matplotlib'], 'Installing matplotlib', root)
}

const repository = 'tectonic-typesetting/tectonic'
const requestHeaders = { 'User-Agent': 'Paper-Orchestrator' }

export async function installTectonic(root: string, log: Progress): Promise<void> {
  log('Finding Tectonic for Windows with built-in BibTeX…')
  const rel = await fetch('https://api.github.com/repos/' + repository + '/releases/latest', {
    headers: requestHeaders, signal: AbortSignal.timeout(30000)
  })
  if (!rel.ok) throw new Error('GitHub releases lookup failed (HTTP ' + rel.status + ').')
  const json = await rel.json() as { assets: Array<{ name: string; browser_download_url: string; digest: string; size: number }> }
  const asset = json.assets.find(a => /^tectonic-[\d.]+-x86_64-pc-windows-msvc\.zip$/i.test(a.name))
  if (!asset || !asset.browser_download_url.startsWith('https://github.com/' + repository + '/releases/download/') ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest) || !(asset.size > 0 && asset.size < 100 * 1024 * 1024))
    throw new Error('No verifiable Windows build was found in the Tectonic release.')
  log('Downloading ' + asset.name + '…')
  const res = await fetch(asset.browser_download_url, { headers: requestHeaders, signal: AbortSignal.timeout(300000) })
  if (!res.ok) throw new Error('Download failed (HTTP ' + res.status + ').')
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length !== asset.size || 'sha256:' + createHash('sha256').update(bytes).digest('hex') !== asset.digest)
    throw new Error('The Tectonic download did not match its published checksum. Try again.')
  log('Verified download. Extracting Tectonic…')
  const files = unzipSync(bytes, { filter: f => /(^|\/)tectonic\.exe$/i.test(f.name) && f.originalSize < 180 * 1024 * 1024 })
  const executables = Object.values(files)
  if (executables.length !== 1) throw new Error('Unexpected Tectonic archive contents.')
  const folder = join(root, 'tectonic')
  const temp = join(folder, randomUUID() + '.exe')
  await fs.mkdir(folder, { recursive: true })
  try {
    await fs.writeFile(temp, executables[0], { flag: 'wx' })
    await invoke(temp, ['--version'], 'Testing Tectonic', folder)
    await fs.rename(temp, join(folder, 'tectonic.exe'))
  } finally {
    await fs.rm(temp, { force: true })
  }
}
