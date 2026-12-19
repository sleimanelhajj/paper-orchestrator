import { Worker } from 'node:worker_threads'
import { join } from 'node:path'
import { promises as fs } from 'node:fs'
import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import type { IncomingMessage } from 'node:http'
import ipaddr from 'ipaddr.js'
import { Parser } from 'htmlparser2'
import { throwIfCancelled } from './types'
import { ATTEMPT_MS, DownloadHosts, within } from './download-control'

export const MAX_PDF = 75 * 1024 * 1024
export interface PdfText {
  pages: string[]
  title: string
  author: string
  total: number
  clipped: boolean
}

export function publicAddress(address: string): boolean {
  return ipaddr.isValid(address) && ipaddr.process(address).range() === 'unicast'
}

export function pdfUrl(raw: string): URL {
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.port || url.username || url.password || raw.length > 4096 ||
      !url.hostname.includes('.') || ipaddr.isValid(url.hostname) || /(?:^|\.)localhost\.?$/i.test(url.hostname)) {
    throw new Error('Unsupported PDF address')
  }
  return url
}

async function request(url: URL, signal: AbortSignal, accept: string): Promise<IncomingMessage> {
  // Resolve once and pin the checked public address. Repeat for every redirect.
  const addresses = await within(signal, 8000, () => lookup(url.hostname, { all: true }))
  const target = addresses.find(a => a.family === 4) ?? addresses[0]
  if (!target || addresses.some(a => !publicAddress(a.address))) throw new Error('Non-public destination')
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const req = get(url, {
      signal, agent: false, family: target.family,
      lookup: (_host, _opts, done) => done(null, target.address, target.family),
      headers: { Accept: accept, 'Accept-Encoding': 'identity', 'User-Agent': 'PaperOrchestrator/0.6.0 (scholarly article reader)' }
    }, resolve).once('error', reject)
    req.setTimeout(8000, () => req.destroy(new Error('Timed out')))
  })
}

export function checkPdf(data: Buffer): Buffer {
  if (data.length > MAX_PDF) throw new Error('PDF exceeds 75 MB')
  if (!data.subarray(0, 1024).includes('%PDF-')) throw new Error('No PDF data')
  return data
}

/** Follow scholarly links only. Never run publisher scripts or forward credentials. */
export function advertisedPdf(html: string, base: string, doi?: string): string | undefined {
  let href = ''
  let articleDoi = ''
  const parser = new Parser({
    onopentag(name, attrs) {
      if (name === 'meta') {
        const key = attrs.name?.toLowerCase()
        if (key === 'citation_pdf_url' && attrs.content) href = attrs.content
        if (key === 'citation_doi') articleDoi = attrs.content?.trim().replace(/^https?:\/\/doi.org\//i, '') ?? ''
      }
      if (!href && name === 'link' && attrs.type?.toLowerCase() === 'application/pdf' &&
        attrs.rel?.toLowerCase().split(/\s+/).includes('alternate')) href = attrs.href
    }
  })
  parser.end(html.split(/<\/head\s*>/i, 1)[0])
  if (doi && articleDoi && doi.toLowerCase() !== articleDoi.toLowerCase()) throw new Error('Publisher DOI mismatch')
  if (!href) return undefined
  return pdfUrl(new URL(href.trim(), base).href).href
}

export async function publicFile(raw: string, signal: AbortSignal, accept: string, limit: number,
  timeoutMs = 20000, hosts = new DownloadHosts()): Promise<{ data: Buffer; url: URL }> {
  const getHop = async (url: URL, timeout: AbortSignal): Promise<Buffer | URL> => {
    const res = await request(url, timeout, accept)
    try {
      if ([301, 302, 303, 307, 308].includes(res.statusCode ?? 0) && res.headers.location) {
        const next = new URL(res.headers.location, url)
        if (next.protocol === 'http:') next.protocol = 'https:'
        return pdfUrl(next.href)
      }
      if (res.statusCode !== 200) throw Object.assign(new Error('HTTP ' + res.statusCode), {
        retryAfter: res.headers['retry-after']
      })
      const html = /text\/html/i.test(res.headers['content-type'] ?? '')
      const cap = html ? Math.min(limit, 2500000) : limit
      const tooLarge = limit === MAX_PDF && !html ? 'PDF exceeds 75 MB' : 'Response too large'
      if (Number(res.headers['content-length']) > cap) throw new Error(tooLarge)
      const parts: Buffer[] = []
      let len = 0
      for await (const part of res) {
        len += part.length
        if (len > cap) throw new Error(tooLarge)
        parts.push(part)
      }
      return Buffer.concat(parts)
    } finally {
      res.destroy()
    }
  }
  return within(signal, timeoutMs, async timeout => {
    let url = pdfUrl(raw)
    for (let hop = 0; hop <= 6; hop++) {
      const result = await hosts.run(url.hostname, timeout, () => getHop(url, timeout))
      if (Buffer.isBuffer(result)) return { data: result, url }
      url = result
    }
    throw new Error('Too many redirects')
  })
}

export async function downloadPdf(raw: string, signal: AbortSignal, doi?: string, hosts = new DownloadHosts()): Promise<Buffer> {
  return within(signal, ATTEMPT_MS, async attempt => {
    let link = raw
    for (let page = 0; page < 2; page++) {
      const result = await publicFile(link, attempt, 'application/pdf,text/html;q=0.9,*/*;q=0.5', MAX_PDF, ATTEMPT_MS, hosts)
      if (result.data.subarray(0, 1024).includes('%PDF-')) return checkPdf(result.data)
      const next = advertisedPdf(result.data.toString('utf8', 0, 750000), result.url.href, doi)
      if (!next || next === link || next === result.url.href) break
      link = next
    }
    throw new Error('Landing page without a readable PDF')
  })
}

export async function readLocalPdf(file: string, signal: AbortSignal): Promise<Buffer> {
  const stat = await fs.lstat(file)
  if (!stat.isFile() || !/\.pdf$/i.test(file) || stat.size > MAX_PDF) throw new Error('Choose a PDF file up to 75 MB')
  return checkPdf(await fs.readFile(file, { signal }))
}

export function extractPdf(data: Buffer, signal: AbortSignal): Promise<PdfText> {
  throwIfCancelled(signal)
  checkPdf(data)
  return new Promise((resolve, reject) => {
    const copy = new Uint8Array(data)
    const worker = new Worker(join(__dirname, '../../resources/pdf-worker.cjs'), {
      workerData: copy, transferList: [copy.buffer], resourceLimits: { maxOldGenerationSizeMb: 320 }
    })
    let ended = false
    const stop = (): void => finish(null)
    const timer = setTimeout(stop, 60000)
    function finish(result: PdfText | null): void {
      if (ended) return
      ended = true
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      void worker.terminate()
      if (result && result.pages.join('').replace(/\s/g, '').length >= 120) resolve(result)
      else reject(new Error('PDF text unavailable. Check for scans, encryption or a damaged file.'))
    }
    signal.addEventListener('abort', stop, { once: true })
    worker.once('message', finish)
    worker.once('error', stop)
    worker.once('exit', stop)
  })
}
