/** Electron-free settings logic (merge + validation), unit-tested. */
import { DEFAULT_MODELS, type AppSettings } from '../shared/ipc'

export function defaultSettings(documentsDir: string): AppSettings {
  return {
    provider: 'chatgpt',
    models: JSON.parse(JSON.stringify(DEFAULT_MODELS)),
    outputDir: documentsDir.replace(/[\\/]+$/, '') + '/Paper Orchestrator',
    semanticScholarApiKey: '',
    usePlotting: true,
    maxReflections: 3,
    plottingCriticRounds: 3,
    concurrency: 3,
    latexPath: '',
    pythonPath: ''
  }
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

export function deepMerge<T>(base: T, over: unknown): T {
  if (!isObj(base) || !isObj(over)) return (over === undefined ? base : (over as T))
  const out: Record<string, unknown> = { ...base }
  for (const [k, v] of Object.entries(over)) {
    if (v === undefined) continue
    out[k] = isObj(out[k]) && isObj(v) ? deepMerge(out[k], v) : v
  }
  return out as T
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

function allBlank(m: unknown): boolean {
  return isObj(m) && Object.keys(m).length > 0 && Object.values(m).every((v) => typeof v !== 'string' || v.trim() === '')
}

/** Older settings files stored Claude even when no provider had been chosen.
 * Give upgraded installs the new default until a user saves a preference in 0.6. */
export function settingsFromDisk(raw: unknown, defaults: AppSettings): AppSettings {
  const s = validateSettings(raw, defaults)
  if (!isObj(raw) || raw.providerChosen !== true) s.provider = defaults.provider
  return s
}

/** Coerces arbitrary stored/submitted data into a valid AppSettings. */
export function validateSettings(raw: unknown, defaults: AppSettings): AppSettings {
  const s = deepMerge(defaults, raw)
  const str = (v: unknown, d: string): string => (typeof v === 'string' ? v : d)
  return {
    provider: s.provider === 'claude' ? 'claude' : 'chatgpt',
    models: {
      claude: { ...defaults.models.claude, ...s.models?.claude },
      // v0.1.x saved every ChatGPT role blank ("Codex default"); treat that as unset so the new defaults apply
      chatgpt: allBlank(s.models?.chatgpt) ? { ...defaults.models.chatgpt } : { ...defaults.models.chatgpt, ...s.models?.chatgpt }
    },
    outputDir: str(s.outputDir, defaults.outputDir).trim() || defaults.outputDir,
    semanticScholarApiKey: str(s.semanticScholarApiKey, '').trim(),
    usePlotting: typeof s.usePlotting === 'boolean' ? s.usePlotting : defaults.usePlotting,
    maxReflections: clampInt(s.maxReflections, 0, 10, defaults.maxReflections),
    plottingCriticRounds: clampInt(s.plottingCriticRounds, 0, 10, defaults.plottingCriticRounds),
    concurrency: clampInt(s.concurrency, 1, 10, defaults.concurrency),
    latexPath: str(s.latexPath, '').trim(),
    pythonPath: str(s.pythonPath, '').trim()
  }
}
