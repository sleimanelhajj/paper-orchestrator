import { useLayoutEffect, useRef, useState } from 'react'
import { StoreProvider, useStore, hasApi, type Screen } from './store'
import SetupScreen from './components/SetupScreen'
import Home from './components/Home'
import ReviewScreen from './components/ReviewScreen'
import HelpCenter from './components/HelpCenter'
import Library from './components/Library'
import HelpWidget from './components/HelpWidget'
import NewPaper from './components/NewPaper'
import RunView from './components/RunView'
import RunsScreen from './components/RunsScreen'
import SettingsScreen from './components/SettingsScreen'
import SkillsScreen from './components/SkillsScreen'
import { BrandMark, Icon, ThemeSwitch } from './components/ui'

const NAV: { id: Screen; label: string; icon: string }[] = [
  { id: 'home', label: 'Welcome', icon: 'home' },
  { id: 'new', label: 'New paper', icon: 'plus' },
  { id: 'review', label: 'Literature review', icon: 'review' },
  { id: 'runs', label: 'Runs', icon: 'runs' },
  { id: 'library', label: 'Library', icon: 'library' },
  { id: 'skills', label: 'Skills', icon: 'skills' },
  { id: 'setup', label: 'Setup', icon: 'setup' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'help', label: 'Help Center', icon: 'help' }
]

function Shell(): JSX.Element {
  const { state, dispatch } = useStore()
  const main = useRef<HTMLElement>(null)
  const [visited, setVisited] = useState({ new: false, review: false })
  const [helpOpen, setHelpOpen] = useState(false)
  const screen = state.screen
  useLayoutEffect(() => {
    main.current?.scrollTo(0, 0)
    if (screen === 'new' || screen === 'review') {
      setVisited(prev => prev[screen] ? prev : { ...prev, [screen]: true })
    }
  }, [screen])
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
  const needsSetup = state.tools !== null && !state.tools.some((t) => (t.id === 'claude' || t.id === 'codex') && t.state === 'ok')
  const enabledSkills = state.skills.filter((s) => s.enabled).length
  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand">
          <span className="brand-mark"><BrandMark /></span>
          Paper Orchestrator
        </div>
        <nav aria-label="Main">
          {NAV.map((n) => {
            const active = state.screen === n.id || (n.id === 'runs' && state.screen === 'run')
            return (
              <button
                key={n.id}
                className={'navbtn' + (active ? ' on' : '')}
                aria-current={active ? 'page' : undefined}
                onClick={() => dispatch({ t: 'screen', screen: n.id })}
              >
                <Icon name={n.icon} />
                {n.label}
                {n.id === 'runs' && running > 0 && <span className="count" title={`${running} running`}>{running}</span>}
                {n.id === 'skills' && enabledSkills > 0 && <span className="count" title={`${enabledSkills} on`}>{enabledSkills}</span>}
                {n.id === 'setup' && needsSetup && <span className="count warn" title="Connect Claude or ChatGPT">!</span>}
              </button>
            )
          })}
        </nav>
        <div className="rail-foot">
          <p className="rail-note">Runs on your own Claude or ChatGPT plan. No API keys.</p>
          <ThemeSwitch />
        </div>
      </aside>
      <main className="main" ref={main}>
        {state.screen === 'home' && <Home />}
        {(visited.review || screen === 'review') && <div hidden={screen !== 'review'}><ReviewScreen /></div>}
        {state.screen === 'help' && <HelpCenter onAsk={() => setHelpOpen(true)} />}
        {state.screen === 'library' && <Library />}
        {state.screen === 'setup' && <SetupScreen />}
        {(visited.new || screen === 'new') && <div hidden={screen !== 'new'}><NewPaper /></div>}
        {state.screen === 'run' && <RunView />}
        {state.screen === 'runs' && <RunsScreen />}
        {state.screen === 'skills' && <SkillsScreen />}
        {state.screen === 'settings' && <SettingsScreen />}
      </main>
      <HelpWidget open={helpOpen} onOpen={setHelpOpen} screen={NAV.find(n => n.id === screen)?.label ?? 'Run progress'} />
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
