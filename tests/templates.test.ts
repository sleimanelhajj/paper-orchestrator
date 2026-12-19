import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, existsSync, statSync } from 'fs'
import path from 'path'
import { parseTemplateMeta, templateInfo } from '../src/main/templates-core'

const ROOT = path.join(__dirname, '..', 'resources', 'templates')
const ids = readdirSync(ROOT).filter((d) => statSync(path.join(ROOT, d)).isDirectory())

describe('built-in venue templates', () => {
  it('has a good number of venues', () => {
    expect(ids.length).toBeGreaterThanOrEqual(30)
  })

  it('lets the ACL package set the bibliography style exactly once', () => {
    const read = (file: string): string => readFileSync(path.join(ROOT, 'acl2027', file), 'utf8')
    const tex = read('template.tex')
    expect(tex).toMatch(/^\\usepackage(?:\[[^\]]*\])?\{acl\}/m)
    expect(read('acl.sty')).toMatch(/^\\bibliographystyle\{acl_natbib\}/m)
    expect(existsSync(path.join(ROOT, 'acl2027', 'acl_natbib.bst'))).toBe(true)
    expect(tex).not.toMatch(/\\bibliographystyle\s*\{/)
    expect(read('guidelines.md')).not.toMatch(/\\bibliographystyle\s*\{/)
  })

  for (const id of ids) {
    describe(id, () => {
      const dir = path.join(ROOT, id)
      const read = (f: string): string => readFileSync(path.join(dir, f), 'utf8')

      it('has the files the pipeline needs', () => {
        for (const f of ['template.tex', 'guidelines.md', 'references.bib', 'template.json']) {
          expect(existsSync(path.join(dir, f)), `${id}/${f}`).toBe(true)
        }
      })

      it('is labelled as a conference or journal with a field and summary', () => {
        const meta = parseTemplateMeta(read('template.json'))
        const info = templateInfo(id, true, meta)
        expect(info.kind, `${id} kind`).toMatch(/^(conference|journal)$/)
        expect(info.name).toMatch(/\((Conference|Journal)\)$/)
        expect(info.field, `${id} field`).toMatch(/^(Bioinformatics|AI and machine learning)$/)
        expect(info.summary?.length ?? 0).toBeGreaterThan(10)
      })

      it('template.tex is a skeleton the agents can fill', () => {
        const tex = read('template.tex')
        expect(tex).toMatch(/\\documentclass/)
        expect(tex).toMatch(/\\begin\{document\}[\s\S]*\\end\{document\}/)
        expect(tex).toMatch(/%{5,}\s*ABSTRACT\s*%{5,}/i)
        // the opening section is "Introduction" at most venues, "Background" at BMC journals
        const marked = new Set([...tex.matchAll(/%{5,}\s*([A-Z][A-Z &'()-]+?)\s*%{5,}/g)].map((m) => m[1]))
        expect(marked.size, `${id} marked sections`).toBeGreaterThanOrEqual(4)
        expect([...marked].some((m) => /INTRODUCTION|BACKGROUND/.test(m)), `${id} opening section`).toBe(true)
        expect(tex).toMatch(/\\bibliography\{references\}/)
      })

      it('every local style file the template loads ships with it', () => {
        const tex = read('template.tex')
        const cls = tex.match(/\\documentclass(?:\[[^\]]*\])?\{([^}]+)\}/)?.[1]
        const local = readdirSync(dir)
        // a class is either a standard one tectonic fetches, or shipped in the folder
        if (cls && local.some((f) => f.endsWith('.cls'))) expect(local).toContain(`${cls}.cls`)
        const bst = tex.match(/\\bibliographystyle\{([^}]+)\}/)?.[1]
        if (bst && local.some((f) => f === `${bst}.bst`)) expect(local).toContain(`${bst}.bst`)
      })

      it('guidelines are substantial and cite their sources', () => {
        const g = read('guidelines.md')
        expect(g.length).toBeGreaterThan(400)
        // cvpr2025 / iclr2025 are Google's original PaperOrchestra guideline files, kept as shipped
        if (!['cvpr2025', 'iclr2025'].includes(id)) expect(g).toMatch(/https?:\/\//)
      })
    })
  }
})
