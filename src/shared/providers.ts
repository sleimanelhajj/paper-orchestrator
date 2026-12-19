import type { ProviderId, ToolCheck, CheckState } from './ipc'

export const PROVIDERS = [
  { id: 'chatgpt', name: 'ChatGPT', cli: 'Codex' },
  { id: 'claude', name: 'Claude', cli: 'Claude Code' }
] as const

type Tools = readonly ToolCheck[] | null

export function providerState(tools: Tools, id: ProviderId): CheckState {
  if (!tools) return 'checking'
  return tools.find(t => t.id === (id === 'chatgpt' ? 'codex' : 'claude'))?.state ?? 'missing'
}

export const available = (tools: Tools, id: ProviderId): boolean => providerState(tools, id) === 'ok'

/** Resolve the selection before submission. Never switch accounts during a request. */
export function chooseProvider(tools: Tools, preference: ProviderId = 'chatgpt'): ProviderId {
  if (available(tools, preference)) return preference
  const other = preference === 'claude' ? 'chatgpt' : 'claude'
  return available(tools, other) ? other : preference
}

export function providerStatus(tools: Tools, id: ProviderId): string {
  const cli = id === 'chatgpt' ? 'Codex' : 'Claude Code'
  switch (providerState(tools, id)) {
    case 'checking': return 'Checking connection…'
    case 'missing': return cli + ' not installed'
    case 'not-signed-in': return 'Sign in to ' + cli
    case 'error': return 'Check connection in Setup'
    case 'ok': return 'Connected via ' + cli
  }
}
