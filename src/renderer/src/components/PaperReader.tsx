import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Highlighter, Minus, NotebookPen, Plus, Send, X } from 'lucide-react'
import type { Article, Passage } from '../../../shared/research'
import type { NoteSource, StudioNote, StudioTurn } from '../../../shared/studio'
import { chooseProvider } from '../../../shared/providers'
import { errorMessage, useResearch } from '../research'
import { useStore } from '../store'
import { markedText, relativeRects, sourceFor } from './notebook-model'
import PdfPage from './PdfPage'

interface Props {
  article: Article
  page?: number
  notes: StudioNote[]
  blocked: boolean
  annotate: (source: NoteSource) => void
  open: (id: string, page?: number) => void
  save: (body: string, sources: NoteSource[]) => Promise<boolean>
}

export default function PaperReader({ article, page = 1, notes, blocked, annotate, save, open }: Props): JSX.Element {
  const { project, articles } = useResearch()
  const { state } = useStore()
  const pdf = !!article.file?.toLowerCase().endsWith('.pdf')
  const [textMode, setTextMode] = useState(!pdf)
  const [pages, setPages] = useState<Passage[]>()
  const [pdfCount, setPdfCount] = useState(0)
  const [current, setCurrent] = useState(page)
  const [zoom, setZoom] = useState(100)
  const [selection, setSelection] = useState<NoteSource>()
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [answer, setAnswer] = useState<StudioTurn>()
  const [error, setError] = useState('')
  const [pdfError, setPdfError] = useState('')
  const surface = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [pageInput, setPageInput] = useState(String(page))
  const reading = useMemo(() => notes.flatMap(n => n.sources.filter(s => s.articleId === article.id).map(s => ({ source: s, note: n }))), [article.id, notes])
  const textIndex = Math.max(0, pages?.findIndex(p => sourceFor(p).page === current) ?? -1)
  const passage = pages?.[textIndex]
  const number = textMode ? passage && sourceFor(passage).page : current
  const marks = reading.filter(n => n.source.page === number && n.source.quote).map(n => n.source)
  const count = textMode ? pages?.length ?? 0 : pdfCount
  const position = textMode ? textIndex + 1 : current
  const same = selection && marks.some(m => m.quote === selection.quote)
  // Keep the model's numbered citations aligned with their verified passage list.
  const answerLinks = answer?.sources.map(sourceFor) ?? []
  if (selection) {
    const index = answerLinks.findIndex(s => s.articleId === selection.articleId && s.page === selection.page && s.quote === selection.quote)
    if (index >= 0) answerLinks[index] = selection
    else if (answerLinks.length < 32) answerLinks.push(selection)
  }

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(scroller.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!textMode || pages) return
    let live = true
    void window.api.studio.pages(project.id, article.id).then(data => {
      if (live) setPages(data.filter(p => p.articleId === article.id && p.text.trim()))
    }).catch(e => { if (live) { setError(errorMessage(e)); setPages([]) } })
    return () => { live = false }
  }, [article.id, project.id, textMode, pages])
  useEffect(() => {
    setPageInput(String(position))
    scroller.current?.scrollTo(0, 0)
  }, [position, textMode])
  useEffect(() => {
    if (pdfCount && current > pdfCount && !textMode) setCurrent(pdfCount)
  }, [current, pdfCount, textMode])

  const clear = (): void => { setSelection(undefined); setAnswer(undefined); setError(''); setQuestion('') }
  const go = (pos: number): void => {
    if (asking || !Number.isInteger(pos) || pos < 1 || pos > count || pos === position) {
      setPageInput(String(position))
      return
    }
    clear()
    setCurrent(textMode && pages ? sourceFor(pages[pos - 1]).page ?? 1 : pos)
  }
  const jump = (s: NoteSource): void => {
    if (s.articleId !== article.id) { open(s.articleId, s.page); return }
    const destination = s.page ?? 1
    if (textMode && pdf && s.page && !pages?.some(p => sourceFor(p).page === destination)) setTextMode(false)
    setCurrent(destination)
    setSelection(s.quote ? s : undefined)
    setAnswer(undefined); setError(''); setQuestion('')
    const y = s.rects?.[0]?.y ?? 0
    requestAnimationFrame(() => scroller.current?.scrollTo({ top: Math.max(0, (surface.current?.offsetHeight ?? 0) * y - 60) }))
  }

  const capture = (): void => {
    const selected = window.getSelection()
    const root = surface.current
    if (asking || !root || !selected?.rangeCount || selected.isCollapsed) return
    const range = selected.getRangeAt(0)
    if (!root.contains(range.commonAncestorContainer)) return
    const quote = selected.toString().trim()
    if (!quote) return
    const rects = textMode ? undefined : relativeRects(root.getBoundingClientRect(), Array.from(range.getClientRects()))
    clear()
    if (quote.length > 8000 || (rects && rects.length > 250)) { setError('Select a shorter passage to save or ask about.'); return }
    setSelection({ articleId: article.id, page: number, quote, rects })
  }

  const ask = async (): Promise<void> => {
    if (!selection?.quote || !question.trim() || asking) return
    setAsking(true); setError(''); setAnswer(undefined)
    try {
      setAnswer(await window.api.studio.ask({ projectId: project.id, mode: 'selection', selection,
        prompt: question.trim(), provider: chooseProvider(state.tools, state.settings?.provider) }))
    } catch (e) { setError(errorMessage(e)) }
    finally { setAsking(false) }
  }

  return <div className="nb-grid nb-reader">
    <section className="card nb-doc" aria-label="Document">
      <header className="nb-row">
        <button className="desk-icon" disabled={asking || position <= 1} aria-label="Previous page" onClick={() => go(position - 1)}><ChevronLeft /></button>
        <input aria-label="Page number" className="input" value={pageInput} disabled={!count || asking}
          onChange={e => setPageInput(e.target.value)} onBlur={() => go(Number(pageInput))}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
        <span className="num">of {count || '—'}</span>
        <button className="desk-icon" disabled={asking || position >= count} aria-label="Next page" onClick={() => go(position + 1)}><ChevronRight /></button>
        {pdf && <button className="btn sm" disabled={asking} onClick={() => { clear(); setPdfError(''); setTextMode(!textMode) }}>{textMode ? 'PDF' : 'Text'}</button>}
        <button className="desk-icon" disabled={zoom <= 75} aria-label="Zoom out" onClick={() => setZoom(zoom - 25)}><Minus /></button>
        <span className="num">{zoom}%</span>
        <button className="desk-icon" disabled={zoom >= 250} aria-label="Zoom in" onClick={() => setZoom(zoom + 25)}><Plus /></button>
      </header>
      {pdfError && <p className="notice" role="status">{pdfError}</p>}
      <div className="nb-scroll" ref={scroller} tabIndex={0} aria-label="Reading area">
        {textMode && <b>{!pages ? 'Loading text…' : passage?.location || 'No readable text. Attach a copy in Library.'}</b>}
        <div ref={surface} className="nb-surface" onMouseUp={capture} onKeyUp={capture}>
          {textMode ? <div className="nb-text" style={{ fontSize: zoom * 0.165 }}>
            {passage && markedText(passage.text, marks).map((chunk, i) => chunk.marked ? <mark key={i}>{chunk.text}</mark> : chunk.text)}
          </div> : <PdfPage project={project.id} article={article.id} page={current} width={width * zoom / 100}
            count={setPdfCount} marks={marks} onError={message => { setPdfError(message); setTextMode(true) }} />}
        </div>
      </div>
    </section>
    <aside className="card nb-margin">
      <header className="nb-row"><h2>{selection ? 'Selected passage' : 'Reading tools'}</h2>
        {selection && <button className="desk-icon" aria-label="Clear selection" disabled={asking} onClick={clear}><X /></button>}
      </header>
      {!selection ? <p>Select text on the page to highlight it, add a note or ask a question.</p> : <>
        <blockquote>{selection.quote}</blockquote>
        <div className="nb-row">
          <button className="btn sm" disabled={blocked || !!same} onClick={() => void save('Highlighted passage', [selection])}><Highlighter size={14} />{same ? 'Saved' : 'Highlight'}</button>
          <button className="btn sm" disabled={asking || blocked} onClick={() => annotate(selection)}><NotebookPen size={14} />Add to note</button>
        </div>
        <form onSubmit={e => { e.preventDefault(); void ask() }}>
          <textarea value={question} disabled={asking} maxLength={2000} className="input" aria-label="Ask about selection"
            onChange={e => setQuestion(e.target.value)} placeholder="What does this passage imply?" />
          <button className="btn sm primary" disabled={asking || !question.trim()}><Send size={14} />{asking ? 'Asking…' : 'Ask about selection'}</button>
          {asking && <button className="btn sm ghost" type="button" onClick={() => void window.api.studio.cancel(project.id).catch(e => setError(errorMessage(e)))}>Cancel</button>}
        </form>
        {answer && <div className="nb-response">
          <p>{answer.answer}</p>
          {answer.sources.map((source, i) => <button className="link" key={i} title={source.text} onClick={() => jump(sourceFor(source))}>
            [{i + 1}] {source.location} · {articles.find(a => a.id === source.articleId)?.title ?? 'Paper'}
          </button>)}
          {answerLinks.length > 32 || answer.answer.length > 50000 ? <p>Ask for a shorter answer to save it with all sources.</p> :
            <button className="btn sm" disabled={blocked} onClick={() => void save(answer.answer, answerLinks)}>Save answer to notebook</button>}
        </div>}
      </>}
      {error && <p role="alert" className="alert">{error}</p>}
      <h3>Linked notes · {reading.length}</h3>
      {reading.map(({ source, note }, index) => <button className="nb-jump" key={index} disabled={asking} onClick={() => jump(source)}>
        <b>{source.page && 'p. ' + source.page + ' · '}{note.body}</b>
        {source.quote && <span>{source.quote}</span>}
      </button>)}
    </aside>
  </div>
}
