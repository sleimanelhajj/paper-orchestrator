import { createRoot } from 'react-dom/client'
import App from './App'
import { initTheme } from './components/ui'
import './styles.css'

// set the theme before the first paint so there is no light flash in dark mode
initTheme()
createRoot(document.getElementById('root')!).render(<App />)
