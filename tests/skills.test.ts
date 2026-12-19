import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'
import {
  importSkill, listSkills, setSkillEnabled, removeSkill, readSkillInstructions, loadSkillsForRun,
  skillsPromptBlock, buildSkillInstructions, MAX_SKILL_CHARS
} from '../src/engine/skills'

let tmp = ''
let n = 0
const fresh = async (name: string): Promise<string> => {
  const d = path.join(tmp, `${name}-${n++}`)
  await fs.mkdir(d, { recursive: true })
  return d
}
beforeAll(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'po-skills-'))
})
afterAll(async () => {
  await fs.rm(tmp, { recursive: true, force: true })
})

const HUMANIZER = '---\nname: "AI Humanizer"\ndescription: Make prose sound human.\n---\n\n# Humanizer\nVary sentence length.\n'

describe('importSkill', () => {
  it('imports a single .md with frontmatter', async () => {
    const dir = await fresh('store')
    const src = path.join(await fresh('src'), 'whatever.md')
    await fs.writeFile(src, HUMANIZER)
    const info = await importSkill(src, dir)
    expect(info.name).toBe('AI Humanizer')
    expect(info.description).toBe('Make prose sound human.')
    expect(info.enabled).toBe(true)
    expect(info.id).toMatch(/^ai-humanizer-[0-9a-f]{6}$/)
    expect(info.files).toEqual(['SKILL.md'])
    const text = await readSkillInstructions(dir, info.id)
    expect(text).toContain('Vary sentence length.')
    expect(text).not.toContain('description:')
    expect((await listSkills(dir)).filter(s => !s.builtIn).map((s) => s.id)).toEqual([info.id])
  })

  it('falls back to file name and first paragraph without frontmatter', async () => {
    const dir = await fresh('store')
    const src = path.join(await fresh('src'), 'plain-style_guide.txt')
    await fs.writeFile(src, '# Title\n\nWrite tersely and avoid filler.\n\nMore.')
    const info = await importSkill(src, dir)
    expect(info.name).toBe('Plain style guide')
    expect(info.description).toBe('Write tersely and avoid filler.')
  })

  it('imports a folder with nested SKILL.md and does not copy scripts', async () => {
    const dir = await fresh('store')
    const src = await fresh('src')
    const root = path.join(src, 'wrapper', 'humanize')
    await fs.mkdir(path.join(root, 'references'), { recursive: true })
    await fs.mkdir(path.join(root, 'scripts'), { recursive: true })
    await fs.writeFile(path.join(root, 'skill.md'), HUMANIZER)
    await fs.writeFile(path.join(root, 'references', 'patterns.md'), 'Avoid "delve".')
    await fs.writeFile(path.join(root, 'scripts', 'run.py'), 'print("pwned")')
    await fs.writeFile(path.join(root, 'tool.exe'), 'MZ')
    const info = await importSkill(src, dir)
    expect(info.files).toEqual(['SKILL.md', 'references/patterns.md'])
    expect(await fs.readdir(path.join(dir, info.id))).not.toContain('scripts')
    const text = await readSkillInstructions(dir, info.id)
    expect(text).toContain('### File: references/patterns.md')
    expect(text).toContain('Avoid "delve".')
    expect(text.indexOf('Vary sentence')).toBeLessThan(text.indexOf('### File'))
  })

  it('uses the only .md in a folder without SKILL.md', async () => {
    const dir = await fresh('store')
    const src = await fresh('src')
    await fs.writeFile(path.join(src, 'rules.md'), 'Be concise.')
    const info = await importSkill(src, dir)
    expect(await readSkillInstructions(dir, info.id)).toBe('Be concise.')
  })

  it.runIf(process.platform === 'win32')('imports a .zip', async () => {
    const dir = await fresh('store')
    const src = await fresh('src')
    const folder = path.join(src, 'zipped-skill')
    await fs.mkdir(folder, { recursive: true })
    await fs.writeFile(path.join(folder, 'SKILL.md'), HUMANIZER)
    await fs.writeFile(path.join(folder, 'notes.md'), 'Extra notes.')
    const zip = path.join(src, 'zipped-skill.zip')
    execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Compress-Archive -LiteralPath $env:PO_SRC -DestinationPath $env:PO_ZIP -Force'], {
      env: { ...process.env, PO_SRC: folder, PO_ZIP: zip }
    })
    const info = await importSkill(zip, dir)
    expect(info.name).toBe('AI Humanizer')
    expect(info.files).toContain('notes.md')
  }, 60_000)

  it('imports a .zip made anywhere: \\ or / names, extra wrapper folder, no escapes', async () => {
    const { zipSync, strToU8 } = await import('fflate')
    const src = await fresh('src')
    const zip = path.join(src, 'wrapped.zip')
    await fs.writeFile(
      zip,
      zipSync({
        'export\\wrapped-skill\\SKILL.md': strToU8(HUMANIZER),
        'export/wrapped-skill/references/notes.md': strToU8('Extra notes.'),
        '../escape.md': strToU8('must not be written'),
        'C:/escape.md': strToU8('must not be written')
      })
    )
    const info = await importSkill(zip, await fresh('store'))
    expect(info.name).toBe('AI Humanizer')
    expect(info.files).toContain('references/notes.md')
    await expect(fs.access(path.join(src, '..', 'escape.md'))).rejects.toThrow()
  })

  it('rejects a broken .zip with a readable message', async () => {
    const src = await fresh('src')
    const zip = path.join(src, 'broken.zip')
    await fs.writeFile(zip, 'not a zip at all')
    await expect(importSkill(zip, await fresh('store'))).rejects.toThrow(/Could not open the \.zip file/)
  })

  it('rejects a folder without SKILL.md', async () => {
    const src = await fresh('src')
    await fs.writeFile(path.join(src, 'a.md'), 'a')
    await fs.writeFile(path.join(src, 'b.md'), 'b')
    await expect(importSkill(src, await fresh('store'))).rejects.toThrow(/No SKILL\.md found in/)
  })
})

describe('skill management', () => {
  it('starts with two bundled skills, remembers switches, and applies the polish last without scripts', async () => {
    const dir = await fresh('store')
    const [structure, polish] = await listSkills(dir)
    expect((await listSkills(dir)).map(s => [s.name, s.builtIn, s.enabled])).toEqual([
      ['Thesis Writing', true, true], ['Academic Humanizer', true, true]
    ])
    expect(await readSkillInstructions(dir, polish.id)).toContain('preserve every number')
    expect((await loadSkillsForRun(dir)).filter(s => s.outline).map(s => s.name)).toEqual([structure.name])
    const file = path.join(await fresh('src'), 'a.md')
    await fs.writeFile(file, HUMANIZER)
    const user = await importSkill(file, dir)
    const ids = [polish.id, user.id, structure.id, user.id]
    expect((await loadSkillsForRun(dir, ids)).map(s => s.name)).toEqual([structure.name, user.name, polish.name])
    await setSkillEnabled(dir, structure.id, false)
    await setSkillEnabled(dir, user.id, false)
    await expect(removeSkill(dir, polish.id)).rejects.toThrow('built-in')
    expect((await listSkills(dir)).map(s => s.enabled)).toEqual([false, true, false])
    expect((await loadSkillsForRun(dir)).map(s => s.name)).toEqual([polish.name])
    await setSkillEnabled(dir, polish.id, false)
    expect(await loadSkillsForRun(dir)).toEqual([])
    expect((await loadSkillsForRun(dir, [structure.id]))[0].outline).toBe(true)
    expect(await loadSkillsForRun(dir)).toEqual([])
  })

  it('enables, disables and removes', async () => {
    const dir = await fresh('store')
    const src = path.join(await fresh('src'), 'a.md')
    await fs.writeFile(src, HUMANIZER)
    const a = await importSkill(src, dir)
    const b = await importSkill(src, dir)
    expect((await loadSkillsForRun(dir)).length).toBe(4)
    await setSkillEnabled(dir, a.id, false)
    expect((await listSkills(dir)).find((s) => s.id === a.id)?.enabled).toBe(false)
    expect((await loadSkillsForRun(dir)).map((s) => s.name)).toEqual(['Thesis Writing', 'AI Humanizer', 'Academic Humanizer'])
    expect((await loadSkillsForRun(dir, [a.id])).length).toBe(1) // explicit ids ignore the enabled flag
    expect(await loadSkillsForRun(dir, [])).toEqual([])
    await removeSkill(dir, a.id)
    await expect(fs.stat(path.join(dir, a.id))).rejects.toThrow()
    expect((await listSkills(dir)).filter(s => !s.builtIn).map((s) => s.id)).toEqual([b.id])
  })

  it('drops index entries whose folder vanished', async () => {
    const dir = await fresh('store')
    const src = path.join(await fresh('src'), 'a.md')
    await fs.writeFile(src, HUMANIZER)
    const a = await importSkill(src, dir)
    await fs.rm(path.join(dir, a.id), { recursive: true })
    expect((await listSkills(dir)).filter(s => !s.builtIn)).toEqual([])
  })

  it('caps instructions at 40,000 chars', async () => {
    const dir = await fresh('store')
    const src = path.join(await fresh('src'), 'big.md')
    await fs.writeFile(src, '---\nname: Big\n---\n' + 'x'.repeat(100_000))
    const info = await importSkill(src, dir)
    expect(info.truncated).toBe(true)
    expect(info.chars).toBeLessThanOrEqual(MAX_SKILL_CHARS)
    expect((await buildSkillInstructions(path.join(dir, info.id))).text.length).toBeLessThanOrEqual(MAX_SKILL_CHARS)
  })

  it('rejects path traversal and unknown ids', async () => {
    const dir = await fresh('store')
    const src = path.join(await fresh('src'), 'a.md')
    await fs.writeFile(src, HUMANIZER)
    await importSkill(src, dir)
    for (const bad of ['..', '../x', '..\\x', 'skills.json', 'nope', '']) {
      await expect(readSkillInstructions(dir, bad)).rejects.toThrow(/Unknown skill/)
      await expect(removeSkill(dir, bad)).rejects.toThrow(/Unknown skill/)
      await expect(setSkillEnabled(dir, bad, true)).rejects.toThrow(/Unknown skill/)
    }
    expect(await loadSkillsForRun(dir, ['../..'])).toEqual([])
  })
})

describe('skillsPromptBlock', () => {
  it('is empty without skills and lists each skill otherwise', () => {
    expect(skillsPromptBlock([])).toBe('')
    const b = skillsPromptBlock([{ name: 'A', instructions: 'do a' }, { name: 'B', instructions: 'do b' }])
    expect(b).toContain('## User skills to apply')
    expect(b).toContain('\\cite{...}')
    expect(b).toContain('### Skill: A\ndo a')
    expect(b).toContain('### Skill: B\ndo b')
  })
})
