import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { zipSync } from 'fflate'
import { installTool } from '../../src/engine/setup'
import { installTectonic, packageArgs, plottingPython } from '../../src/engine/setup/installers'
import * as proc from '../../src/engine/llm/proc'

let root: string
let calls: proc.RunOptions[]
const ok = (stdout = '') => ({ code: 0, stdout, stderr: '' })
const missing = { code: 1, stdout: '', stderr: 'Not available' }
const log = () => {}
const file = async (p: string) => {
  await fs.mkdir(join(p,'..'), {recursive: true})
  await fs.writeFile(p, 'fixture')
}

beforeEach(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'po-setup-'))
  for (const name of ['USERPROFILE', 'HOME', 'LOCALAPPDATA', 'APPDATA']) vi.stubEnv(name, root)
  calls = []
  vi.spyOn(proc, 'runProcess').mockImplementation(async o => {
    calls.push(o)
    if (o.cmd.endsWith('winget.exe')) {
      if (o.args[0] === '--version') return ok('v1.27.0')
      const id = o.args[2]
      if (id === 'Python.Python.3.13') await file(join(root,'Programs','Python','Python313','python.exe'))
      if (id === 'OpenAI.Codex' || id === 'Anthropic.ClaudeCode')
        await file(join(root,'Microsoft','WinGet','Packages',id + '_abc',
          id === 'OpenAI.Codex' ? 'codex-x86_64-pc-windows-msvc.exe' : 'claude.exe'))
      return ok()
    }
    if (o.cmd.endsWith('python.exe')) {
      if (o.args.includes('venv')) await file(plottingPython(root))
      if (o.args.includes('-c')) return ok(JSON.stringify([o.cmd, o.cmd === plottingPython(root) && calls.some(c => c.args.includes('matplotlib'))]))
      return ok()
    }
    if (o.args[0] === '--version') return ok('Test version')
    return missing
  })
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  await fs.rm(root,{recursive:true,force:true})
})

it.each(['claude', 'codex'] as const)('installs %s without Node and stops at sign-in', async id => {
  expect((await installTool(id, { toolsDir: root }, log)).state).toEqual('not-signed-in')
  expect((await installTool(id, { toolsDir: root }, log)).state).toEqual('not-signed-in')
  expect(calls.filter(c => c.args[0] === 'install').map(c => c.args)).toEqual([packageArgs(id)])
  expect(packageArgs(id)).toContain(id === 'claude' ? 'Anthropic.ClaudeCode' : 'OpenAI.Codex')
  expect(calls.some(c => c.cmd.includes('npm'))).toBe(false)
})

it.each([false,true])('provisions private plotting packages with existing Python %s', async present => {
  const base = join(root,'Programs','Python','Python313','python.exe')
  if (present) await file(base)
  const result = await installTool('python', { toolsDir: root }, log)
  expect(result).toMatchObject({state:'ok',detail:plottingPython(root)})
  expect(calls.some(c => c.args.includes('Python.Python.3.13'))).toBe(!present)
  expect(calls.find(c => c.args.includes('venv'))?.cmd).toBe(base)
  expect(calls.find(c => c.args.includes('matplotlib'))?.cmd).toBe(plottingPython(root))
  const count = calls.length
  await installTool('python', {toolsDir: root},log)
  expect(calls.slice(count).some(c => c.args.includes('pip'))).toBe(false)
})

it('serializes installs and reports failures even if the installer returns a success code', async () => {
  const running = installTool('pdflatex', {toolsDir: root},log)
  await expect(installTool('latex', {toolsDir: root},log)).rejects.toThrow(/already running/)
  const failed = await running
  expect(failed.state).toBe('error')
  expect(failed.detail).toContain('could not verify')
  expect(calls.find(c => c.args[0] === 'install')?.args).toContain('MiKTeX.MiKTeX')
  vi.mocked(proc.runProcess).mockResolvedValue(missing)
  expect((await installTool('python', {toolsDir: root},log)).detail).toContain('App Installer')
})

it('checks the Tectonic release digest and extracts only the compiler', async () => {
  const body = zipSync({'dir/tectonic.exe':Buffer.from('compiler'),'../other.exe':Buffer.from('ignore')})
  const asset = { name:'tectonic-0.17.0-x86_64-pc-windows-msvc.zip',size:body.length,digest:'sha256:'+'0'.repeat(64),
    browser_download_url:'https://github.com/tectonic-typesetting/tectonic/releases/download/v1/file.zip' }
  vi.stubGlobal('fetch', async (url: string) => url.includes('api.github.com') ?
    new Response(JSON.stringify({assets:[asset]})) : new Response(body))
  await expect(installTectonic(root,log)).rejects.toThrow(/checksum/)
  expect(calls).toHaveLength(0)
  asset.digest = 'sha256:' + createHash('sha256').update(body).digest('hex')
  await installTectonic(root,log)
  expect(await fs.readFile(join(root,'tectonic','tectonic.exe'),'utf8')).toBe('compiler')
  expect(await fs.readdir(root)).toEqual(['tectonic'])
})
