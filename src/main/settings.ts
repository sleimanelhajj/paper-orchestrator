import { app } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'
import type { AppSettings } from '../shared/ipc'
import { defaultSettings, settingsFromDisk, validateSettings } from './settings-core'

const file = (): string => join(app.getPath('userData'), 'settings.json')
const defaults = (): AppSettings => {
  const d = defaultSettings(app.getPath('documents'))
  d.outputDir = join(app.getPath('documents'), 'Paper Orchestrator')
  return d
}

export async function loadSettings(): Promise<AppSettings> {
  let raw: unknown = {}
  try {
    raw = JSON.parse(await fs.readFile(file(), 'utf8'))
  } catch {
    /* first run or corrupt file: use defaults */
  }
  return settingsFromDisk(raw, defaults())
}

export async function saveSettings(s: AppSettings): Promise<AppSettings> {
  const clean = validateSettings(s, defaults())
  await fs.mkdir(clean.outputDir, { recursive: true })
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  await fs.writeFile(file(), JSON.stringify({ ...clean, providerChosen: true }, null, 2), 'utf8')
  return clean
}
