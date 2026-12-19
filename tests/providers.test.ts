import { describe, it, expect } from 'vitest'
import { available, chooseProvider, providerStatus } from '../src/shared/providers'
import type { CheckState, ToolCheck } from '../src/shared/ipc'

const tools = (codex: CheckState, claude: CheckState): ToolCheck[] => [
  { id: 'codex', state: codex }, { id: 'claude', state: claude }
] as ToolCheck[]

describe('AI availability', () => {
  it('prefers ChatGPT and respects a deliberate choice when both accounts are connected', () => {
    expect(chooseProvider(tools('ok','ok'))).toBe('chatgpt')
    expect(chooseProvider(tools('ok','ok'), 'claude')).toBe('claude')
  })
  it('picks the signed-in provider and explains missing or signed-out tools', () => {
    expect(chooseProvider(tools('not-signed-in','ok'))).toBe('claude')
    expect(chooseProvider(tools('ok','missing'),'claude')).toBe('chatgpt')
    expect(providerStatus(tools('not-signed-in','ok'),'chatgpt')).toContain('Sign in')
    expect(providerStatus(tools('ok','missing'),'claude')).toContain('not installed')
  })
  it('leaves both actions disabled until a provider is ready', () => {
    for (const state of [null,tools('missing','not-signed-in'),tools('checking','error')]) {
      expect(available(state, 'chatgpt')).toBe(false)
      expect(available(state, 'claude')).toBe(false)
    }
  })
})
