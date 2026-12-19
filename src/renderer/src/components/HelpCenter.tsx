import { useState } from 'react'
import { GUIDES } from '../../../shared/help'
import { useStore } from '../store'
import { Icon, Page } from './ui'

export default function HelpCenter({ onAsk }: { onAsk: () => void }): JSX.Element {
  const { dispatch } = useStore()
  const [filter, setFilter] = useState('')
  const guides = GUIDES.filter(g => filter.toLowerCase().trim().split(/\s+/).every(word =>
    (g.group + ' ' + g.title + ' ' + g.body).toLowerCase().includes(word)))
  return (
    <Page title="Help Center" lead="Search the offline guides or ask a question about Paper Orchestrator.">
      <div className="help-grid">
        <section aria-label="Offline guides">
          <input type="search" className="input" aria-label="Search guides" placeholder="Search guides, e.g. figures or citations" value={filter} onChange={e => setFilter(e.target.value)} />
          <div className="card guides">
            {!guides.length && <div className="card-pad">No matching guides. <button className="link" onClick={() => setFilter('')}>Clear search</button></div>}
            {guides.map(g => <details key={g.title} open={filter.trim() && guides.length === 1 ? true : undefined}>
              <summary>{g.title}</summary><p>{g.body}</p>
              <button className="link" onClick={() => dispatch({ t: 'screen', screen: g.screen })}>{g.link} <Icon name="arrow" /></button>
            </details>)}
          </div>
        </section>
        <section className="card ask">
          <h2>Ask AI</h2>
          <p>Ask for the next step on any screen. The assistant uses the built-in guides, the screen name and your questions. It leaves your research files out of the chat.</p>
          <button className="btn primary" onClick={onAsk}><Icon name="chat" />Open chat</button>
        </section>
      </div>
    </Page>
  )
}
