/// <reference types="vite/client" />
import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFWorker, TextLayer } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { NoteSource } from '../../../shared/studio'

interface Props {
  project: string
  article: string
  page: number
  width: number
  marks: NoteSource[]
  count: (total: number) => void
  onError: (message: string) => void
}

/** One local worker and document per open reader. Render only the current page. */
export default function PdfPage({ project, article, page, width, marks, count, onError }: Props): JSX.Element {
  const [doc, setDoc] = useState<PDFDocumentProxy>()
  const [rendering, setRendering] = useState(true)
  const layer = useRef<HTMLDivElement>(null)
  const failure = useRef(onError)
  failure.current = onError

  useEffect(() => {
    let live = true
    let port: Worker | undefined
    let worker: PDFWorker | undefined
    let task: PDFDocumentLoadingTask | undefined
    const fail = (): void => { if (live) failure.current('Could not display the PDF. Showing available text instead.') }
    async function load(): Promise<void> {
      const [pdf, data] = await Promise.all([import('pdfjs-dist'), window.api.studio.pdf(project, article)])
      if (!live) return
      // Use a bundled module worker directly so file: windows do not need blob: worker permissions.
      port = new Worker(workerUrl, { type: 'module' })
      port.onerror = fail
      worker = pdf.PDFWorker.fromPort({ port })
      task = pdf.getDocument({ data, worker, isEvalSupported: false })
      const result = await task.promise
      if (live) { setDoc(result); count(result.numPages) }
    }
    void load().catch(fail)
    return () => {
      live = false
      const close = (): void => { worker?.destroy(); port?.terminate() }
      if (task) void task.destroy().then(close, close)
      else close()
    }
  }, [article, project, count])

  useEffect(() => {
    const root = layer.current
    if (!doc || !root || width < 1 || page < 1 || page > doc.numPages) return
    let live = true
    let text: TextLayer | undefined
    let painting: { cancel(): void } | undefined
    setRendering(true)
    async function paint(host: HTMLDivElement, file: PDFDocumentProxy): Promise<void> {
      const [pdf, sheet] = await Promise.all([import('pdfjs-dist'), file.getPage(page)])
      if (!live) return
      const size = sheet.getViewport({ scale: 1 })
      const scale = Math.min(width / size.width, 4096 / Math.max(size.width, size.height))
      const viewport = sheet.getViewport({ scale })
      const density = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(viewport.width, viewport.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width * density)
      canvas.height = Math.ceil(viewport.height * density)
      canvas.style.width = viewport.width + 'px'
      canvas.style.height = viewport.height + 'px'
      canvas.setAttribute('aria-hidden', 'true')
      const runs = document.createElement('div')
      runs.className = 'nb-text-layer'
      runs.style.setProperty('--scale-factor', String(viewport.scale))
      host.replaceChildren(canvas, runs)
      const rendering = sheet.render({ canvasContext: canvas.getContext('2d')!, viewport, transform: [density, 0, 0, density, 0, 0] })
      painting = rendering
      text = new pdf.TextLayer({ container: runs, viewport, textContentSource: sheet.streamTextContent() })
      await Promise.all([rendering.promise, text.render()])
      if (live) setRendering(false)
    }
    void paint(root, doc).catch(() => { if (live) failure.current('Could not render this page. Showing available text instead.') })
    return () => {
      live = false
      painting?.cancel()
      text?.cancel()
      root.replaceChildren()
    }
  }, [doc, page, width])

  return <>
    <div ref={layer} className="nb-pdf" aria-label={'PDF page ' + page} />
    {rendering ? <span className="nb-wait" role="status">Rendering page…</span> :
      marks.flatMap((s, i) => (s.rects ?? []).map((rect, j) => <i key={i + '-' + j} className="nb-highlight" aria-hidden
        style={{ left: rect.x * 100 + '%', top: rect.y * 100 + '%', width: rect.width * 100 + '%', height: rect.height * 100 + '%' }} />))}
  </>
}
