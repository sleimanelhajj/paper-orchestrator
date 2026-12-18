import { describe, expect, it } from 'vitest'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { chooseCodexModel, parseConfigModel, parseModelsCache, resolveCodexModel } from '../../src/engine/llm/codex-models'
import { classifyError, ProviderLimitError, ProviderModelError } from '../../src/engine/llm/errors'

const CACHE = JSON.stringify({
  client_version: '0.178.0',
  models: [
    { slug: 'gpt-6.2-astra', visibility: 'list', priority: 2 },
    { slug: 'gpt-reserve', visibility: 'hide', priority: 4 },
    { slug: 'gpt-6.3-astra', visibility: 'list', priority: 1 }
  ]
})

describe('Codex default model', () => {
  it('reads only the top-level model key from config.toml', () => {
    expect(parseConfigModel('model = "gpt-5.5"\n[profiles.x]\nmodel = "other"\n')).toBe('gpt-5.5')
    expect(parseConfigModel('[profiles.x]\nmodel = "other"\n')).toBeNull()
  })

  it('lists visible models best first', () => {
    expect(parseModelsCache(CACHE)).toEqual({ available: ['gpt-6.3-astra', 'gpt-6.2-astra'], all: ['gpt-6.2-astra', 'gpt-reserve', 'gpt-6.3-astra'] })
  })

  it('keeps Codex default when it is valid, replaces it when stale', () => {
    const { available, all } = parseModelsCache(CACHE)
    expect(chooseCodexModel({ configModel: 'gpt-6.2-astra', available, all })).toBe('')
    expect(chooseCodexModel({ configModel: 'gpt-5.5', available, all })).toBe('gpt-6.3-astra')
    expect(chooseCodexModel({ configModel: null, available, all })).toBe('gpt-6.3-astra')
    expect(chooseCodexModel({ configModel: 'gpt-5.5', available: [], all: [] })).toBe('')
  })

  it('resolves from a codex home folder and never overrides an explicit model', async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), 'po-codexhome-'))
    await fs.writeFile(path.join(home, 'config.toml'), 'model = "gpt-5.5"\n')
    await fs.writeFile(path.join(home, 'models_cache.json'), CACHE)
    expect(await resolveCodexModel('', home)).toBe('gpt-6.3-astra')
    expect(await resolveCodexModel('my-model', home)).toBe('my-model')
    expect(await resolveCodexModel('', path.join(home, 'missing'))).toBe('')
    await fs.rm(home, { recursive: true, force: true })
  })
})

describe('classifyError', () => {
  it('reports an unsupported model as a model error, not a usage limit', () => {
    const out = [
      'rate_limits: {"primary": {"used_percent": 3}}',
      "warning: Model metadata for `gpt-5.5` not found. Defaulting to fallback metadata; this can degrade performance and cause issues.",
      "ERROR: The 'gpt-5.5' model is not supported when using Codex with a ChatGPT account."
    ].join('\n')
    const e = classifyError(out, 'ChatGPT')
    expect(e).toBeInstanceOf(ProviderModelError)
    expect(e.message).toContain('"gpt-5.5"')
    expect(e.message).toContain('Settings')
  })

  it('still reports real usage limits', () => {
    expect(classifyError("You've hit your usage limit. Try again later.", 'ChatGPT')).toBeInstanceOf(ProviderLimitError)
    expect(classifyError('Error: 429 Too Many Requests', 'ChatGPT')).toBeInstanceOf(ProviderLimitError)
    expect(classifyError('rate_limit_exceeded', 'Claude')).toBeInstanceOf(ProviderLimitError)
  })

  it('ignores rate-limit status lines in otherwise ordinary failures', () => {
    const e = classifyError('rate_limits: {"primary": {"used_percent": 3}}\nERROR: something else broke', 'ChatGPT')
    expect(e).not.toBeInstanceOf(ProviderLimitError)
    expect(e.message).toContain('something else broke')
  })
})
