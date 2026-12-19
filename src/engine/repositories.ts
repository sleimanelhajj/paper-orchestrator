import { publicFile } from './pdf'
import { pmcId, type ScholarPaper } from './scholar'
import { throwIfCancelled } from './types'

const BUCKET = 'https://pmc-oa-opendata.s3.amazonaws.com/'
export interface OpenCopy { pdf?: string; text?: string }

type FetchArticleFile = typeof publicFile

/** Resolve only explicitly published versions of a matching, open, non-retracted article. */
export async function pmcCopy(paper: ScholarPaper, signal: AbortSignal, get: FetchArticleFile = publicFile): Promise<OpenCopy> {
  const id = pmcId(paper.pmcid)
  if (!id) return {}
  const list = await get(BUCKET + '?list-type=2&prefix=' + id + '.&delimiter=%2F', signal, 'application/xml', 256000)
  const versions = Array.from(list.data.toString().matchAll(/<Prefix>(PMC\d+)\.(\d{1,5})\/<\/Prefix>/g))
    .filter(m => m[1] === id).map(m => Number(m[2])).sort((a, b) => b - a)
  if (!versions.length) throw new Error('No public PMC files')
  const version = versions[0]
  const base = id + '.' + version + '/' + id + '.' + version
  const metadata = await get(BUCKET + base + '.json', signal, 'application/json', 1200000)
  const info = JSON.parse(metadata.data.toString())
  if (info.pmcid !== id || Number(info.version) !== version || info.is_retracted ||
      !(info.is_pmc_openaccess || info.is_manuscript) ||
      (paper.doi && info.doi?.toLowerCase() !== paper.doi.toLowerCase())) throw new Error('No matching open PMC version')
  const url = (value: unknown, ext: string): string | undefined =>
    typeof value === 'string' && value.split('?')[0] === 's3://pmc-oa-opendata/' + base + ext ? BUCKET + base + ext : undefined
  return { pdf: url(info.pdf_url, '.pdf'), text: url(info.text_url, '.txt') }
}

export async function articleText(url: string, signal: AbortSignal): Promise<string> {
  const response = await publicFile(url, signal, 'text/plain', 5000000, 45000)
  throwIfCancelled(signal)
  const text = response.data.toString('utf8').trim()
  if (text.length < 1200 || text.includes('\u0000') || /^<(?:html|!doctype|error|\?xml)/i.test(text)) {
    throw new Error('No readable repository text')
  }
  return text
}
