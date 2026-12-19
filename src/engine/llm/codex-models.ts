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

export type CodexTier = 'strong' | 'standard' | 'fast'

/** Closest available model for a tier: strongest listed, the everyday "-sol" model, or the cheap "luna" one. */
export function pickForTier(tier: CodexTier, available: string[]): string {
  if (available.length === 0) return ''
  const sol = available.find((m) => /-sol$/i.test(m))
  if (tier === 'strong') return available[0]
  if (tier === 'standard') return sol ?? available[0]
  return available.find((m) => /luna/i.test(m)) ?? sol ?? available[0]
}

/**
 * Resolves the model for one Codex call.
 * - empty: Codex's own default, unless that default is stale (see chooseCodexModel)
 * - a model this account's cache doesn't list: the closest model for the role's tier
 * - otherwise (or with no cache to check against): unchanged
 * `onSwap` reports a replacement so the run log can say so.
 */
export async function resolveCodexModel(
  requested: string,
  codexHome?: string,
  tier: CodexTier = 'standard',
  onSwap?: (from: string, to: string) => void
): Promise<string> {
  const want = requested.trim()
  const info = await readCodexModelInfo(codexHome)
  if (!want) return chooseCodexModel(info)
  if (info.all.length === 0 || info.all.includes(want)) return want
  const alt = pickForTier(tier, info.available)
  if (alt && alt !== want) onSwap?.(want, alt)
  return alt || want
}
