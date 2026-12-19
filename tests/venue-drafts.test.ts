import { describe, expect, it } from 'vitest'
import { readFileSync, promises as fs } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { draftFiles, draftInfo, extraVenues, writeDraft, type DraftVenue } from '../src/main/venue-drafts'

const root = join(__dirname, '..', 'resources', 'templates')
const venues: DraftVenue[] = [...JSON.parse(readFileSync(join(root, 'venue-index.json'), 'utf8')), ...extraVenues]

describe('offline drafting library', () => {
  it('includes distinct, searchable conferences and journals across disciplines', () => {
    expect(venues.filter(v => v.kind === 'conference').length).toBeGreaterThan(1000)
    expect(venues.filter(v => v.kind === 'journal').length).toBeGreaterThan(5000)
    expect(new Set(venues.map(v => v.field)).size).toBeGreaterThanOrEqual(25)
    expect(new Set(venues.map(v => draftInfo(v).id)).size).toBe(venues.length)
    expect(new Set(venues.map(v => v.name.toLowerCase())).size).toBe(venues.length)
    expect(venues.some(v => v.keywords.includes('NEJM'))).toBe(true)
  })
  it('generates complete manuscript skeletons with a single bibliography and venue provenance', () => {
    const invalid = []
    for (const v of venues) {
      const files = draftFiles(v)
      const tex = files['template.tex']
      const meta = draftInfo(v)
      if (!meta.draft || !meta.field || !meta.name || !meta.summary || meta.summary.includes('undefined') ||
          !/\\documentclass/.test(tex) || !/\\begin\{document\}[\s\S]*\\end\{document\}/.test(tex) ||
          !['ABSTRACT','INTRODUCTION','RELATED WORK','CONCLUSION'].every(s => tex.includes('%%%%% ' + s + ' %%%%%')) ||
          (tex.match(/\\bibliography\{references\}/g) || []).length !== 1 ||
          (tex.match(/\\bibliographystyle\{/g) || []).length !== (v.layout === 'acl' ? 0 : 1) ||
          !files['guidelines.md'].includes(v.name) || !files['SOURCE.md'].includes('https://') ||
          !JSON.parse(files['template.json']).draft) invalid.push(v.name)
    }
    expect(invalid).toEqual([])
  }, 20000)
  it('writes the chosen template and bundles the unchanged ACL style for related conferences', async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), 'po-draft-'))
    try {
      const venue = venues.find(v => v.name.endsWith('(EMNLP)'))!
      await writeDraft(venue, dir, root)
      expect(await fs.readFile(join(dir, 'template.tex'), 'utf8')).toContain('\\usepackage[review]{acl}')
      for (const name of ['acl.sty','acl_natbib.bst']) {
        expect((await fs.readFile(join(dir, name))).equals(await fs.readFile(join(root,'acl2027',name)))).toBe(true)
      }
      expect(await fs.readdir(dir)).toContain('ACL-SOURCE.md')
    } finally {
      await fs.rm(dir, {recursive:true, force:true})
    }
  })
})
