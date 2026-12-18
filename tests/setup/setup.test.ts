import { describe, expect, it } from 'vitest'
import os from 'os'
import path from 'path'
import { promises as fs } from 'fs'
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
  it('checkTools returns the four tools', async () => {
    const toolsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'po-tools-'))
    const checks = await checkTools({ toolsDir })
    expect(checks.map((c) => c.id)).toEqual(['claude', 'codex', 'latex', 'python'])
    expect(checks.find((c) => c.id === 'python')!.installable).toBe(false)
  }, 60000)

  it('python install returns guidance, not installable', async () => {
    const toolsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'po-tools-'))
    const r = await installTool('python', { toolsDir }, () => undefined)
    expect(r.installable).toBe(false)
    expect(r.detail).toContain('python.org')
  }, 60000)

  it('finds tectonic.exe in toolsDir and honours a latex override', async () => {
    const toolsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'po-tools-'))
    await fs.mkdir(path.join(toolsDir, 'tectonic'), { recursive: true })
    const exe = path.join(toolsDir, 'tectonic', 'tectonic.exe')
    await fs.writeFile(exe, '')
    const t = await detectToolchain({ toolsDir })
    expect(t.latex).toEqual({ kind: 'tectonic', path: exe })
    const other = path.join(toolsDir, 'pdflatex.exe')
    await fs.writeFile(other, '')
    expect((await detectToolchain({ toolsDir, latexPath: other })).latex).toEqual({ kind: 'pdflatex', path: other })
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
