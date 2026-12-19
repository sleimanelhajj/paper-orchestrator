import { app } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'
import type { TemplateInfo } from '../shared/ipc'
import { parseTemplateMeta, templateInfo } from './templates-core'

export const builtInTemplatesDir = (): string =>
  app.isPackaged ? join(process.resourcesPath, 'templates') : join(app.getAppPath(), 'resources/templates')
export const userTemplatesDir = (): string => join(app.getPath('userData'), 'templates')

async function scan(dir: string, builtIn: boolean): Promise<TemplateInfo[]> {
  let entries: import('fs').Dirent[] = []
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const out: TemplateInfo[] = []
  for (const e of entries) {
    if (!e.isDirectory()) continue
    try {
      await fs.access(join(dir, e.name, 'template.tex'))
      await fs.access(join(dir, e.name, 'guidelines.md'))
    } catch {
      continue
    }
    const meta = parseTemplateMeta(await fs.readFile(join(dir, e.name, 'template.json'), 'utf8').catch(() => null))
    out.push(templateInfo(e.name, builtIn, meta))
  }
  return out
}

export async function listTemplates(): Promise<TemplateInfo[]> {
  const builtIn = await scan(builtInTemplatesDir(), true)
  const user = (await scan(userTemplatesDir(), false)).filter((t) => !builtIn.some((b) => b.id === t.id))
  return [...builtIn, ...user].sort((a, b) => a.name.localeCompare(b.name))
}

export async function resolveTemplateDir(id: string): Promise<string | null> {
  for (const base of [builtInTemplatesDir(), userTemplatesDir()]) {
    const p = join(base, id)
    try {
      await fs.access(join(p, 'template.tex'))
      return p
    } catch {
      /* next */
    }
  }
  return null
}
