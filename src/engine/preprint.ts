import { Parser } from 'htmlparser2'
import { getJson } from './indexes/request'
import { publicFile } from './pdf'
import type { ScholarPaper } from './scholar'

interface Copy { pdf: string; xml: string; archive: string }

export function preprintServer(paper: ScholarPaper): 'biorxiv' | 'medrxiv' | undefined {
  if (!/^10\.(?:1101|64898)\/(?:\d{4}\.\d{2}\.\d{2}\.)?\d+$/i.test(paper.doi ?? '')) return
  const provider = [paper.venue, ...(paper.foundIn ?? []), ...(paper.landingUrls ?? [])].join(' ')
  if (/\bmedrxiv\b/i.test(provider)) return 'medrxiv'
  if (/\bbiorxiv\b/i.test(provider)) return 'biorxiv'
}

/** A DOI lookup identifies a specific deposited version on the original preprint server. */
export async function preprintCopy(paper: ScholarPaper, signal: AbortSignal, read = getJson): Promise<Copy | undefined> {
  const archive = preprintServer(paper)
  if (!archive) return
  const result = await read('https://api.biorxiv.org/details/' + archive + '/' + paper.doi, signal)
  const versions: any[] = Array.isArray(result?.collection) ? result.collection.filter((r: any) =>
    r?.doi === paper.doi && String(r.server).toLowerCase() === archive && /^[1-9]\d{0,3}$/.test(String(r.version))) : []
  const version = versions.sort((a, b) => Number(b.version) - Number(a.version))[0]
  if (!version || /withdraw|retract/i.test([version.type, version.title].join(' '))) return
  const root = 'https://www.' + archive + '.org/content/'
  const xml = version.jatsxml
  if (typeof xml !== 'string' || !xml.startsWith(root) || !/^early\/\d{4}\/\d{2}\/\d{2}\/[\d.]+\.source\.xml$/.test(xml.slice(root.length))
    || !xml.endsWith('/' + paper.doi!.split('/')[1] + '.source.xml')) return
  return { archive: version.server, xml, pdf: root + paper.doi + 'v' + version.version + '.full.pdf' }
}

/** Extract visible article text. Ignore XML instructions, external references and non-article material. */
export function preprintText(xml: string, doi: string): string {
  let id = '', body = '', header = '', depth = 0, ignore = 0
  let readingId = false, inBody = false, summary = false, complete = false, invalid = false
  const parser = new Parser({
    onopentag(tag, attrs) {
      depth++
      if (tag === 'article' && /withdraw|retract/i.test(attrs['article-type'] ?? '')) invalid = true
      if (ignore || ['back', 'sub-article', 'supplementary-material', 'script', 'style', 'tex-math'].includes(tag)) {
        ignore++
        return
      }
      if (tag === 'article-id' && attrs['pub-id-type'] === 'doi') readingId = true
      if (tag === 'body') inBody = true
      if (tag === 'abstract' || tag === 'article-title') summary = true
    },
    ontext(str) {
      if (ignore) return
      if (readingId) id += str
      else if (inBody) body += str
      else if (summary) header += str
    },
    onclosetag(tag, implied) {
      depth--
      if (ignore) { ignore--; return }
      if (tag === 'article-id') readingId = false
      if (tag === 'abstract' || tag === 'article-title') { summary = false; header += '\n\n' }
      if (tag === 'body') { inBody = false; complete = !implied }
      if (['title', 'p', 'sec', 'tr', 'li'].includes(tag)) body += '\n\n'
      if (tag === 'td' || tag === 'th') body += ' '
      if (tag === 'article' && (implied || depth !== 0)) invalid = true
    }
  }, { xmlMode: true, decodeEntities: true })
  parser.end(xml)
  if (invalid || !complete || id.trim().toLowerCase() !== doi.toLowerCase() ||
      body.replace(/\s+/g, ' ').trim().length < 1200 || /^(withdrawn|retracted)\b/i.test(header.trim())) {
    throw new Error('No readable repository text')
  }
  return (header + body).replace(/[ \t]+/g, ' ').replace(/(?: *\r?\n){3,}/g, '\n\n').trim()
}

export async function readPreprint(url: string, doi: string, signal: AbortSignal): Promise<string> {
  const data = await publicFile(url, signal, 'application/xml,text/xml', 8000000, 30000)
  return preprintText(data.data.toString('utf8'), doi)
}

export function plosPdf(doi?: string): string | undefined {
  const code = doi?.toLowerCase().match(/^10\.1371\/journal\.(pone|pbio|pmed|pcbi|pgen|ppat|pntd|pgph|pclm|pdig|pwat)\.\d+$/)?.[1]
  const journals: Record<string, string> = {
    pone: 'plosone', pbio: 'plosbiology', pmed: 'plosmedicine', pcbi: 'ploscompbiol',
    pgen: 'plosgenetics', ppat: 'plospathogens', pntd: 'plosntds', pgph: 'globalpublichealth',
    pclm: 'climate', pdig: 'digitalhealth', pwat: 'water'
  }
  if (code && journals[code]) return 'https://journals.plos.org/' + journals[code] + '/article/file?id=' + doi + '&type=printable'
}
