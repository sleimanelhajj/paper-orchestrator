import { app } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'
import type { TemplateInfo } from '../shared/ipc'
import { draftInfo, extraVenues, type DraftVenue } from './venue-drafts'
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

let index: Promise<Map<string, DraftVenue>> | undefined

function drafts(): Promise<Map<string, DraftVenue>> {
  if (!index) {
    index = fs.readFile(join(builtInTemplatesDir(), 'venue-index.json'), 'utf8').then(text => {
      const records: DraftVenue[] = JSON.parse(text)
      return new Map([...records, ...extraVenues].map(v => ['draft-' + v.id, v]))
    }).catch(err => {
      index = undefined
      console.warn('Could not load draft venue index', err)
      return new Map<string, DraftVenue>()
    })
  }
  return index
}

export async function listTemplates(): Promise<TemplateInfo[]> {
  const builtIn = await scan(builtInTemplatesDir(), true)
  const catalog = await drafts()
  const user = (await scan(userTemplatesDir(), false)).filter(t => !catalog.has(t.id) && !builtIn.some(b => b.id === t.id))
  const sorted = [...builtIn, ...user].sort((a, b) => a.name.localeCompare(b.name))
  return [...sorted, ...Array.from(catalog.values(), draftInfo).sort((a, b) => a.name.localeCompare(b.name))]
}

export async function resolveTemplate(id: string): Promise<string | DraftVenue | null> {
  if (typeof id !== 'string' || !id || id === '.' || id === '..' || /[\\/:]/.test(id)) return null
  if (id.startsWith('draft-')) {
    const venue = (await drafts()).get(id)
    if (venue) return venue
  }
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
