// One short-lived worker per document. Only PDF bytes go in, only text comes out.
const { parentPort, workerData } = require('node:worker_threads')

async function read() {
  const { getDocumentProxy } = await import('unpdf')
  const doc = await getDocumentProxy(workerData, { isEvalSupported: false, useWorkerFetch: false, verbosity: 0 })
  try {
    const meta = await doc.getMetadata().catch(() => ({}))
    const pages = []
    let remaining = 220000
    let clipped = false
    for (let i = 1; i <= Math.min(100, doc.numPages) && remaining > 0; i++) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      const text = content.items.map(item => item.str || '').join(' ').replace(/\s+/g, ' ').trim()
      if (text.length > remaining) clipped = true
      pages.push(text.slice(0, remaining))
      remaining -= text.length
      page.cleanup()
    }
    const title = typeof meta.info?.Title === 'string' ? meta.info.Title.trim().slice(0, 300) : ''
    const author = typeof meta.info?.Author === 'string' ? meta.info.Author.trim().slice(0, 200) : ''
    return { title, author, pages, total: doc.numPages, clipped: clipped || pages.length < doc.numPages }
  } finally {
    await doc.cleanup()
  }
}

read().then(result => parentPort.postMessage(result), () => parentPort.postMessage(null))
