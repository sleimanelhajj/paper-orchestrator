import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'

/**
 * Picks the model for a Codex call when the user left the role's model empty.
 *
 * Codex falls back to `model = "..."` in ~/.codex/config.toml. The Codex desktop app writes that line,
 * and it can name a model the CLI no longer accepts for ChatGPT sign-ins (e.g. "gpt-5.5" after the
 * account moved on). ~/.codex/models_cache.json holds the models the account can use right now, so:
 *   - config default is in the cache (or there is no cache) -> '' (let Codex use its default)
 *   - config default is missing from the cache               -> the top listed model from the cache
 */
export interface CodexModelInfo {
  configModel: string | null
  available: string[] // listed models, best first
  all: string[] // every slug in the cache, hidden ones included
}

export function parseConfigModel(toml: string): string | null {
  // only the top-level key, before the first [table]
  const top = toml.split(/^\s*\[/m)[0]
  const m = top.match(/^\s*model\s*=\s*["']([^"']+)["']/m)
  return m ? m[1].trim() : null
}

export function parseModelsCache(json: string): { available: string[]; all: string[] } {
  const data = JSON.parse(json) as { models?: { slug?: string; visibility?: string; priority?: number }[] }
  const models = (data.models ?? []).filter((m) => typeof m.slug === 'string' && m.slug)
  const available = models
    .filter((m) => (m.visibility ?? 'list') === 'list')
    .sort((a, b) => (a.priority ?? 1e9) - (b.priority ?? 1e9))
    .map((m) => m.slug as string)
  return { available, all: models.map((m) => m.slug as string) }
}

export function chooseCodexModel(info: CodexModelInfo): string {
  if (info.all.length === 0) return '' // no cache: trust Codex's own default
  if (info.configModel && info.all.includes(info.configModel)) return ''
  return info.available[0] ?? ''
}

export async function readCodexModelInfo(codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')): Promise<CodexModelInfo> {
  let configModel: string | null = null
  let available: string[] = []
  let all: string[] = []
  try {
    configModel = parseConfigModel(await fs.readFile(path.join(codexHome, 'config.toml'), 'utf8'))
  } catch {
    /* no config */
  }
  try {
    ;({ available, all } = parseModelsCache(await fs.readFile(path.join(codexHome, 'models_cache.json'), 'utf8')))
  } catch {
    /* no or unreadable cache */
  }
  return { configModel, available, all }
}

/** Resolves an empty model to a usable one (see above). Non-empty models are returned unchanged. */
export async function resolveCodexModel(requested: string, codexHome?: string): Promise<string> {
  if (requested.trim()) return requested.trim()
  return chooseCodexModel(await readCodexModelInfo(codexHome))
}
