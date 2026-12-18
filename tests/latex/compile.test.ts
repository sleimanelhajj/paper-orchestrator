import { describe, it, expect } from 'vitest'
import { existsSync, promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { compileLatex, extractLatexErrors, pageCountFromLog, countPdfPages } from '../../src/engine/latex/compile'

const TECTONIC = 'C:\\Users\\Sleiman\\bin\\tectonic.exe'

describe('extractLatexErrors', () => {
  it('extracts ! errors with line numbers and undefined citations', () => {
    const log = [
      '! Undefined control sequence.',
      'l.12 \\foo',
      '            bar',
      "LaTeX Warning: Citation `smith2020' on page 1 undefined on input line 20.",
      "LaTeX Warning: Reference `fig:x' on page 2 undefined on input line 30.",
      'error: failed to open file'
    ].join('\n')
    const errs = extractLatexErrors(log)
    expect(errs[0]).toContain('Undefined control sequence')
    expect(errs[0]).toContain('line 12')
    expect(errs.some((e) => e.includes('smith2020'))).toBe(true)
    expect(errs.some((e) => e.includes('fig:x'))).toBe(true)
    expect(errs.some((e) => e.startsWith('error:'))).toBe(true)
  })
  it('reads page count from log', () => {
    expect(pageCountFromLog('Output written on a.pdf (7 pages, 12345 bytes).')).toBe(7)
  })
})

describe('compileLatex', () => {
  it('throws a clear error when LaTeX is not installed', async () => {
    await expect(compileLatex('x.tex', { latex: null, python: null }, {})).rejects.toThrow(/LaTeX not installed/)
  })

  const run = existsSync(TECTONIC) ? it : it.skip
  run(
    'compiles a tiny document with tectonic and reports errors for a broken one',
    async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'po-tex-'))
      const tc = { latex: { kind: 'tectonic' as const, path: TECTONIC }, python: null }
      const good = path.join(dir, 'good.tex')
      await fs.writeFile(good, '\\documentclass{article}\n\\begin{document}\nHello world.\n\\end{document}\n')
      const ok = await compileLatex(good, tc, { timeoutMs: 600_000 })
      expect(ok.log).toBeTruthy()
      expect(ok.ok).toBe(true)
      expect(existsSync(ok.pdfPath)).toBe(true)
      expect(await countPdfPages(ok.pdfPath)).toBe(1)

      const bad = path.join(dir, 'bad.tex')
      await fs.writeFile(bad, '\\documentclass{article}\n\\begin{document}\n\\undefinedmacro\n\\end{document}\n')
      const res = await compileLatex(bad, tc, { timeoutMs: 600_000 })
      expect(res.ok).toBe(false)
      expect(res.errors.length).toBeGreaterThan(0)
      expect(res.errors.join('\n')).toMatch(/undefined/i)
    },
    900_000
  )
})
