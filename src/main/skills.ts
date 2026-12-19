import { app, dialog, type BrowserWindow } from 'electron'
import { join } from 'path'
import type { SkillImportKind, SkillInfo } from '../shared/ipc'
import { importSkill, listSkills, readSkillInstructions, removeSkill, setSkillEnabled } from '../engine/skills'

export const skillsDir = (): string => join(app.getPath('userData'), 'skills')

export const listSkillsMain = (): Promise<SkillInfo[]> => listSkills(skillsDir())

export async function importSkillMain(kind: SkillImportKind, win: BrowserWindow | null): Promise<SkillInfo | null> {
  const opts =
    kind === 'folder'
      ? { title: 'Choose a skill folder', properties: ['openDirectory' as const] }
      : {
          title: 'Choose a skill file',
          properties: ['openFile' as const],
          filters: [{ name: 'Skills', extensions: ['md', 'txt', 'zip', 'markdown'] }]
        }
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  if (r.canceled || !r.filePaths[0]) return null
  return importSkill(r.filePaths[0], skillsDir())
}

export async function setSkillEnabledMain(id: string, enabled: boolean): Promise<SkillInfo[]> {
  await setSkillEnabled(skillsDir(), id, enabled)
  return listSkills(skillsDir())
}

export async function removeSkillMain(id: string): Promise<SkillInfo[]> {
  await removeSkill(skillsDir(), id)
  return listSkills(skillsDir())
}

export const readSkillMain = (id: string): Promise<string> => readSkillInstructions(skillsDir(), id)
