import { useStore } from '../store'
import { Icon } from './ui'

function Manuscript({ review = false }: { review?: boolean }): JSX.Element {
  return (
    <svg viewBox="0 0 126 96" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <ellipse cx="63" cy="83" rx="49" ry="5" fill="var(--rule)" opacity=".55" />
      <g stroke="var(--pencil)" strokeWidth="1.3" fill="var(--sheet)">
        <rect x="38" y="12" width="57" height="69" rx="3" transform="rotate(11 66 46)" />
        <rect x="31" y="12" width="57" height="69" rx="3" transform="rotate(-9 60 46)" />
      </g>
      <rect x="34" y="8" width="57" height="74" rx="3" fill="var(--sheet)" stroke="var(--ink-2)" strokeWidth="1.5" />
      <path d="M43 18h26M43 23h18" stroke="var(--ink)" strokeWidth="2.5" />
      <g stroke="var(--ink-3)" strokeWidth="1.6">
        <path d="M43 32h38M43 37h38M43 42h28M43 68h38M43 73h23" />
        {review ? <path d="M43 48h34M43 53h38M43 58h30" /> : <path d="M43 50h14M43 55h14M43 60h10" />}
      </g>
      {review ? <g>
        <path stroke="#efb646" strokeWidth="4.5" opacity=".6" d="M42 37h35M42 48h19M42 58h28" />
        <circle cx="82" cy="52" r="18" fill="var(--sheet)" fillOpacity=".84" stroke="var(--pencil-ink)" strokeWidth="3" />
        <path d="m95 65 12 12" stroke="var(--pencil-ink)" strokeWidth="6" />
        <path d="M72 47h20M72 52h17M72 57h11" stroke="var(--pencil)" strokeWidth="2.2" />
      </g> : <g>
        <path d="M64 60v-6m6 6V49m6 11v-9m6 9V46" stroke="var(--pencil)" strokeWidth="3.6" />
        <path d="M84 49l-7 4 .5-8 20-29 6 4Z" fill="#f2bf60" stroke="var(--ink-2)" strokeWidth="1.5" />
        <path d="m78 45 6 4m10-28 6 4" stroke="var(--ink-2)" strokeWidth="1.5" />
      </g>}
    </svg>
  )
}

export default function Home(): JSX.Element {
  const { state, dispatch } = useStore()
  const provider = state.tools?.some(t => (t.id === 'claude' || t.id === 'codex') && t.state === 'ok')
  const latex = state.tools?.some(t => t.id === 'latex' && t.state === 'ok')
  const ready = !state.tools ? 'Checking setup…' : !provider ? 'Connect an AI provider' : latex ? 'Ready for both workflows' : 'Ready for literature reviews'
  return (
    <div className="page welcome">
      <header className="welcome-head">
        <p className="kicker">Getting started</p>
        <h1>Welcome to Paper Orchestrator</h1>
        <p>Begin with a question or turn your own results into a paper.</p>
      </header>
      <div className="choices">
        <section className="card choice">
          <Manuscript />
          <h2>Write a paper</h2>
          <p>Choose your research folder. Supply an idea and experiment log or let the agent draft them. Then select your conference or journal.</p>
          <span>PDF and editable LaTeX</span>
          <button className="btn primary big" onClick={() => dispatch({ t: 'screen', screen: 'new' })}>New paper <Icon name="arrow" /></button>
        </section>
        <section className="card choice">
          <Manuscript review />
          <h2>Review the literature</h2>
          <p>Draft a review, a related work section or a thesis chapter. Search the web, your PDF folders and the Library. Open source passages to check claims.</p>
          <span>Word, Markdown, BibTeX and a linked report</span>
          <button className="btn big" onClick={() => dispatch({ t: 'screen', screen: 'review' })}>Literature review <Icon name="arrow" /></button>
        </section>
      </div>
      <section className="card start-list">
        <button onClick={() => dispatch({ t: 'screen', screen: 'setup' })}>
          <Icon name="setup" /><span><b>{ready}</b><small>Connect Claude or ChatGPT. Full papers also need LaTeX.</small></span><Icon name="arrow" />
        </button>
        <button onClick={() => dispatch({ t: 'screen', screen: 'runs' })}>
          <Icon name="runs" /><span><b>Follow your runs</b><small>Keep the app open. Check progress, stop a run or reopen saved results.</small></span><Icon name="arrow" />
        </button>
        <button onClick={() => dispatch({ t: 'screen', screen: 'help' })}>
          <Icon name="help" /><span><b>Visit the Help Center</b><small>Find a step-by-step guide or ask AI about the app.</small></span><Icon name="arrow" />
        </button>
      </section>
    </div>
  )
}
