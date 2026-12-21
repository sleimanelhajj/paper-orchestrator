import { describe, expect, it, vi } from 'vitest'
import os from 'os'
import path from 'path'
import { promises as fs } from 'fs'
import * as proc from '../../src/engine/llm/proc'
import { checkTools, compareVersionsDesc, detectToolchain, findDesktopClaude, installTool, testConnection } from '../../src/engine/setup'
import { makeFakeCli } from '../llm/fake-cli'

describe('Claude Code bundled with the Claude desktop app', () => {
  it('sorts version folders newest first', () => {
    expect(['2.1.99', '2.1.352', '2.0.400'].sort(compareVersionsDesc)).toEqual(['2.1.352', '2.1.99', '2.0.400'])
  })

  it('finds the newest claude.exe under the Store app and the classic app folders', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'po-desktop-'))
    const local = path.join(root, 'Local')
    const roaming = path.join(root, 'Roaming')
    const put = async (...parts: string[]): Promise<string> => {
      const p = path.join(...parts, 'claude.exe')
      await fs.mkdir(path.dirname(p), { recursive: true })
      await fs.writeFile(p, '')
      return p
    }
    expect(await findDesktopClaude(local, roaming)).toBeNull()
    // Store app layout: Claude-Data\<package>\claude-code\<version>\<build>\claude.exe
    await put(local, 'Claude-Data', 'anthropicpbc.claude_x', 'claude-code', '2.1.99', 'aaa')
    const newest = await put(local, 'Claude-Data', 'anthropicpbc.claude_x', 'claude-code', '2.1.352', '5edfc5887702')
    // Classic app layout: %APPDATA%\Claude\claude-code\<version>\claude.exe
    await put(roaming, 'Claude', 'claude-code', '2.0.400')
    // a version folder without an exe is ignored
    await fs.mkdir(path.join(local, 'Claude-Data', 'anthropicpbc.claude_x', 'claude-code', '9.9.9'), { recursive: true })
    expect(await findDesktopClaude(local, roaming)).toBe(newest)
    await fs.rm(root, { recursive: true, force: true })
  })
})

describe('setup', () => {
  it('offers installation for both providers, both TeX options and Python', async () => {
    const toolsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'po-tools-'))
    const checks = await checkTools({ toolsDir })
    expect(checks.map((c) => c.id)).toEqual(['codex', 'claude', 'latex', 'python', 'pdflatex'])
    expect(checks.every(c => c.installable)).toBe(true)
  }, 60000)

  it('rejects commands outside the installation allowlist', async () => {
    await expect(installTool('other' as 'python', { toolsDir: os.tmpdir() }, () => undefined)).rejects.toThrow(/Unknown tool/)
  })

  it('finds tectonic.exe in toolsDir and honours a latex override', async () => {
    const toolsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'po-tools-'))
    await fs.mkdir(path.join(toolsDir, 'tectonic'), { recursive: true })
    const exe = path.join(toolsDir, 'tectonic', 'tectonic.exe')
    await fs.writeFile(exe, '')
    const mock = vi.spyOn(proc, 'runProcess').mockImplementation(async o => ({
      code: o.args[0] === '--version' ? 0 : 1, stdout: 'version 2', stderr: ''
    }))
    try {
    const t = await detectToolchain({ toolsDir })
    expect(t.latex).toEqual({ kind: 'tectonic', path: exe })
    const other = path.join(toolsDir, 'pdflatex.exe')
    await fs.writeFile(other, '')
    expect((await detectToolchain({ toolsDir, latexPath: other, engine: 'pdflatex' })).latex).toBeNull()
    const bibtex = path.join(toolsDir, 'bibtex.exe')
    await fs.writeFile(bibtex, '')
    expect((await detectToolchain({ toolsDir, latexPath: other })).latex).toEqual({ kind: 'pdflatex', path: other, bibtex })
    } finally {
      mock.mockRestore()
      await fs.rm(toolsDir, { recursive: true, force: true })
    }
  }, 60000)

  it('testConnection works against a fake CLI and reports failures', async () => {
    const f = await makeFakeCli('claude')
    await f.setMode({ answer: 'OK' })
    expect((await testConnection('claude', f.cli)).ok).toBe(true)
    await f.setMode({ mode: 'limit' })
    const r = await testConnection('claude', f.cli)
    expect(r.ok).toBe(false)
    expect(r.detail).toMatch(/limit/i)
  })
})
