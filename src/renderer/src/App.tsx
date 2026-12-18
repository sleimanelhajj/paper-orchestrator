import { StoreProvider, useStore, hasApi, type Screen } from './store'
import SetupScreen from './components/SetupScreen'
import NewPaper from './components/NewPaper'
import RunView from './components/RunView'
import RunsScreen from './components/RunsScreen'
import SettingsScreen from './components/SettingsScreen'

const NAV: { id: Screen; label: string; glyph: string }[] = [
  { id: 'new', label: 'New paper', glyph: '§' },
  { id: 'runs', label: 'Runs', glyph: '¶' },
  { id: 'setup', label: 'Setup', glyph: '†' },
  { id: 'settings', label: 'Settings', glyph: '‡' }
]

function Shell(): JSX.Element {
  const { state, dispatch } = useStore()
  if (!hasApi()) {
    return (
      <div className="no-api">
        <h1>Paper Orchestrator</h1>
        <p>This page needs the desktop app. The bridge to the app (window.api) is missing, so nothing can run here.</p>
        <p className="muted">Start it with npm run dev, or open the installed app.</p>
      </div>
    )
  }
  const running = Object.values(state.runs).filter((r) => !r.done).length
  const needsSetup = state.tools !== null && state.screen !== 'setup' && !state.tools.some((t) => (t.id === 'claude' || t.id === 'codex') && t.state === 'ok')
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <span className="brand-mark">P</span>
          <span className="brand-name">Paper<br />Orchestrator</span>
        </div>
        <nav>
          {NAV.map((n) => {
            const active = state.screen === n.id || (n.id === 'runs' && state.screen === 'run')
            return (
              <button key={n.id} className={'nav' + (active ? ' active' : '')} onClick={() => dispatch({ t: 'screen', screen: n.id })}>
                <span className="glyph" aria-hidden>{n.glyph}</span>
                {n.label}
                {n.id === 'runs' && running > 0 && <span className="pill">{running}</span>}
                {n.id === 'setup' && needsSetup && <span className="pill warn">!</span>}
              </button>
            )
          })}
        </nav>
        <p className="side-foot">Runs on your own Claude or ChatGPT account. No API keys.</p>
      </aside>
      <main className="main">
        {state.screen === 'setup' && <SetupScreen />}
        {state.screen === 'new' && <NewPaper />}
        {state.screen === 'run' && <RunView />}
        {state.screen === 'runs' && <RunsScreen />}
        {state.screen === 'settings' && <SettingsScreen />}
      </main>
    </div>
  )
}

export default function App(): JSX.Element {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}
