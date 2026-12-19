import { Worker } from 'node:worker_threads'
import { join } from 'node:path'
import { promises as fs } from 'node:fs'
import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import type { IncomingMessage } from 'node:http'
import ipaddr from 'ipaddr.js'
import { throwIfCancelled } from './types'

export const MAX_PDF = 25 * 1024 * 1024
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

async function request(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  // Resolve once and pin the checked public address. Repeat for every redirect.
  const addresses = await lookup(url.hostname, { all: true })
  const target = addresses.find(a => a.family === 4) ?? addresses[0]
  if (!target || addresses.some(a => !publicAddress(a.address))) throw new Error('Non-public destination')
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    get(url, {
      signal, agent: false, family: target.family,
      lookup: (_host, _opts, done) => done(null, target.address, target.family),
      headers: { Accept: 'application/pdf', 'User-Agent': 'PaperOrchestrator/0.5 (scholarly PDF reader)' }
    }, resolve).once('error', reject)
  })
}

export function checkPdf(data: Buffer): Buffer {
  if (data.length > MAX_PDF) throw new Error('PDF exceeds 25 MB')
  if (!data.subarray(0, 1024).includes('%PDF-')) throw new Error('No PDF data')
  return data
}

export async function downloadPdf(raw: string, signal: AbortSignal): Promise<Buffer> {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(30000)])
  let url = pdfUrl(raw)
  for (let hop = 0; hop <= 4; hop++) {
    const res = await request(url, timeout)
    try {
      if ([301, 302, 303, 307, 308].includes(res.statusCode ?? 0) && res.headers.location) {
        url = pdfUrl(new URL(res.headers.location, url).href)
        continue
      }
      if (res.statusCode !== 200 || Number(res.headers['content-length']) > MAX_PDF || /text\/html/i.test(res.headers['content-type'] ?? ''))
        throw new Error('No accessible PDF within 25 MB')
      const parts: Buffer[] = []
      let len = 0
      for await (const part of res) {
        len += part.length
        if (len > MAX_PDF) throw new Error('PDF exceeds 25 MB')
        parts.push(part)
      }
      return checkPdf(Buffer.concat(parts))
    } finally {
      res.destroy()
    }
  }
  throw new Error('Too many redirects')
}

export async function readLocalPdf(file: string, signal: AbortSignal): Promise<Buffer> {
  const stat = await fs.lstat(file)
  if (!stat.isFile() || !/\.pdf$/i.test(file) || stat.size > MAX_PDF) throw new Error('Choose a PDF file up to 25 MB')
  return checkPdf(await fs.readFile(file, { signal }))
}

export function extractPdf(data: Buffer, signal: AbortSignal): Promise<PdfText> {
  throwIfCancelled(signal)
  checkPdf(data)
  return new Promise((resolve, reject) => {
    const worker = new Worker(join(__dirname, '../../resources/pdf-worker.cjs'), {
      workerData: new Uint8Array(data), resourceLimits: { maxOldGenerationSizeMb: 320 }
    })
    let ended = false
    const stop = (): void => finish(null)
    const timer = setTimeout(stop, 35000)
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
