import { describe, expect, it } from 'vitest'
import os from 'os'
import path from 'path'
import { promises as fs } from 'fs'
import { checkTools, detectToolchain, installTool, testConnection } from '../../src/engine/setup'
import { makeFakeCli } from '../llm/fake-cli'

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
