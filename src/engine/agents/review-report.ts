import type { ExportTable } from '../export-documents'
import type { ReviewSupport } from './review-grounding'
import { formats } from '../../shared/review-format'
import { canonicalDoi, publicationVenue } from '../scholar'
import { INDEX_NAMES } from '../../shared/indexes'
import type { ReviewOptions } from '../../shared/ipc'
import { evidenceSummary, type Evidence } from '../evidence'
import type { ScholarPaper } from '../scholar'

export interface ReviewSection {
  heading: string
  paragraphs: { text: string; sources: number[]; support: ReviewSupport[] }[]
}
type Source = { id: number; key: string; paper: ScholarPaper; evidence: Evidence }
type Query = { query: string; eligible: number; failed: boolean }

function escape(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}
function md(s: string): string {
  return escape(s.replace(/\s+/g, ' ')).replace(/([\\*_[\]`#|])/g, '\\$1')
}
function sourceLink(p: ScholarPaper): string {
  const doi = canonicalDoi(p.doi)
  if (doi) return 'https://doi.org/' + doi.split('/').map(encodeURIComponent).join('/')
  if (p.arxivId) return 'https://arxiv.org/abs/' + encodeURIComponent(p.arxivId)
  if (p.pmid && /^\d+$/.test(p.pmid)) return 'https://pubmed.ncbi.nlm.nih.gov/' + p.pmid + '/'
  if (p.ericId && /^E[JD]\d+$/.test(p.ericId)) return 'https://eric.ed.gov/?id=' + p.ericId
  if (p.pmcid && /^PMC\d+$/.test(p.pmcid)) return 'https://pmc.ncbi.nlm.nih.gov/articles/' + p.pmcid + '/'
  return 'https://www.semanticscholar.org/search?q=' + encodeURIComponent(p.title)
}

function tex(text: string): string {
  const special: Record<string, string> = { '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' }
  return text.replace(/[\\~^{}#%$&_]/g, ch => special[ch] ?? '\\' + ch)
}

function fileLink(s: Source): string | undefined {
  const file = s.evidence.file
  return file && /^papers\/[^\\/:*?"<>|\x00-\x1f]+\.(?:pdf|txt)$/i.test(file)
    ? file.split('/').map(encodeURIComponent).join('/') : undefined
}

function supportLink(ref: ReviewSupport, source: Source): string {
  const page = /^Page (\d+)$/.exec(ref.location)
  const file = fileLink(source)
  const link = file && page && file.endsWith('.pdf') ? file + '#page=' + page[1] :
    file && ref.location === 'Article text' ? file : '#ref-' + ref.source
  return '<blockquote><a href="' + escape(link) + '">[' + ref.source + '] ' + escape(ref.location) +
    '</a> · ' + escape(source.paper.title) + '<p>“' + escape(ref.quote) + '”</p></blockquote>'
}

export function renderReview(input: ReviewOptions, sections: ReviewSection[], sources: Source[], queries: Query[], rejected = 0) {
  const used = new Set(sections.flatMap(s => s.paragraphs.flatMap(p => p.sources)))
  const format = input.reviewFormat ?? 'review'
  const range = (input.fromYear ? 'from ' + input.fromYear + ' ' : '') + 'through ' + input.researchCutoff
  const n = (label: Evidence['label']): number => sources.filter(s => s.evidence.label === label).length
  const note = [used.size + ' cited', sources.length + ' selected', n('Full text') + ' full text', n('Partial text') + ' partial text',
    n('Abstract only') + ' abstract only'].join(' · ') + '. ' +
    (queries.length ? 'Web search ' + range + (input.openAccessOnly ? ', open access only' : '') : 'Local papers only') +
    (input.fullTextOnly ? '. Complete text required' : '') + '.'
  const longPrompt = input.topic.length > 160 || input.topic.includes('\n')
  const title = format === 'paper' ? 'Related work' : format === 'thesis' || longPrompt ? 'Literature review' : input.topic
  const scope = [title !== input.topic ? input.topic : '', input.focus].filter(Boolean).join('\n')
  const document: ExportTable = { title, columns: ['Section', 'Text'], rows: [], prose: true }
  const markdown = ['# ' + md(title)]
  const latex = [(format === 'thesis' ? '\\chapter' : '\\section') + '{' + tex(title) + '}']
  const html = ['<header><small>Paper Orchestrator &nbsp; / &nbsp; ' + formats[format].title + '</small><h1>' + escape(title) +
    '</h1><p>' + escape(note) + '</p><p>Open a paragraph’s source passages to check the interpretation. Quotes match the extracted text. A match alone cannot establish that a claim is correct.</p></header>']
  if(format==='thesis') {
    const paragraphs = sections.flatMap(s=>s.paragraphs)
    const words=paragraphs.reduce((total,p)=>total+p.text.trim().split(/\s+/).length,0)
    const compared=paragraphs.filter(p=>p.sources.length>1).length
    const thin=sections.filter(s=>s.paragraphs.length<2).map(s=>s.heading)
    html.push('<p>'+sections.length+' sections · '+words+' words · '+compared+' paragraphs citing multiple studies</p>')
    if(sections.length<(input.thesisSections ?? 5) || words<600 || thin.length || used.size<3 || !compared)
      html.push('<p class="warning">Limited chapter coverage. Check for missing perspectives and direct comparisons before using this draft.'+
        (thin.length?' Short sections include '+escape(thin.join(', '))+'.':'')+'</p>')
  }
  if (rejected) html.push('<p class="warning">Omitted ' + rejected + ' duplicate or unsupported items. Check the coverage of this draft.</p>')
  if (scope) html.push('<details><summary>Review prompt</summary><p>' + escape(scope) + '</p></details>')
  for (const s of sections) {
    html.push('<h2>' + escape(s.heading) + '</h2>')
    markdown.push('## ' + md(s.heading))
    latex.push((format === 'thesis' ? '\\section' : '\\subsection') + '{' + tex(s.heading) + '}')
    for (const p of s.paragraphs) {
      const labels = p.sources.map(id => '[' + id + ']').join(' ')
      const links = p.sources.map(id => '<a href="#ref-' + id + '">[' + id + ']</a>').join(' ')
      html.push('<p>' + escape(p.text) + ' ' + links + '</p><details><summary>Source passages (' + p.support.length + ')</summary>' +
        p.support.map(ref => supportLink(ref, sources[ref.source - 1])).join('') + '</details>')
      markdown.push(md(p.text) + ' ' + labels)
      document.rows.push([s.heading, p.text + ' ' + labels])
      const keys = p.sources.map(id => sources[id - 1].key).join(',')
      const punctuation = p.text.match(/[.!?。！？]$/u)?.[0] ?? ''
      latex.push(tex(punctuation ? p.text.slice(0,-1) : p.text) + '~\\cite{' + keys + '}' + punctuation)
    }
  }
  for (const cited of [true, false]) {
    const list = sources.filter(s => used.has(s.id) === cited)
    if (!list.length) continue
    const heading = cited ? 'References' : 'Additional reading'
    html.push('<h2>' + heading + '</h2>')
    if (cited) markdown.push('## ' + heading)
    for (const source of list) {
      const { id, paper: p, key, evidence } = source
      const file = fileLink(source)
      const url = p.source === 'local' && file && !p.doi ? file : sourceLink(p)
      const label = evidenceSummary(evidence)
      const open = file?.endsWith('.txt') ? 'Open article text' : 'Open PDF'
      const pdf = file ? ' · <a href="' + escape(file) + '">' + open + '</a>' : ''
      const found = p.foundIn?.map(name => INDEX_NAMES[name]).filter(Boolean).join(', ')
      const year = p.year || p.publicationDate?.slice(0,4)
      const venue = publicationVenue(p.journal || p.venue)
      const byline = [p.authors.join(', '), venue, year, canonicalDoi(p.doi)].filter(Boolean).join(' · ')
      const missing = [!p.authors.length && 'authors', !year && 'year', !venue && 'venue'].filter(Boolean).join(', ')
      const warning = missing ? '<br><span class="warning">Check missing ' + missing + ' before submission.</span>' : ''
      html.push('<p id="ref-' + id + '" class="ref">[' + id + '] <a href="' + escape(url) + '" rel="noreferrer">' +
        escape(p.title) + '</a><br>' + (byline ? escape(byline) + ' · ' : '') + '<code>' + escape(key) + '</code><br><strong>' + escape(label) + '</strong>' +
        pdf + (found ? ' · Found in ' + escape(found) : '') + warning + '</p>')
      if (!cited) continue
      const publication = [venue, year || 'n.d.', canonicalDoi(p.doi)].filter(Boolean).join(', ')
      const authors = p.authors.length ? p.authors.join(', ') + '. ' : ''
      document.rows.push(['References', '[' + id + '] ' + authors + p.title + '. ' + publication])
      markdown.push('[' + id + '] ' + md(authors) + '[' + md(p.title) + '](<' + url + '>) — ' + md(publication))
    }
  }
  if (queries.length) {
    html.push('<h2>Search record</h2>')
    for (const q of queries) {
      const detail = q.query + ' · ' + (q.failed ? 'search failed' : q.eligible + ' eligible before deduplication')
      html.push('<p class="ref">' + escape(detail) + '</p>')
    }
  }
  return {
    document, latex: latex.join('\n\n') + '\n',
    markdown: markdown.join('\n\n') + '\n',
    html: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'"><title>${escape(title)}</title>
<style>body{color:#202e45;max-width:44rem;margin:3rem auto;padding:0 5%;font:18px/1.65 Georgia,serif;overflow-wrap:anywhere}header{border-bottom:1px solid #a8bcd4;padding-bottom:1rem}small{font:bold .8rem system-ui;color:#22578c;letter-spacing:.1em;text-transform:uppercase}h1,h2{line-height:1.15;text-wrap:balance}h2{margin-top:2rem;break-after:avoid}a{color:#175895;text-underline-offset:.16em}header p,.ref{color:#435974;font:15px/1.65 system-ui}.ref{break-inside:avoid}details{margin:1rem 0;color:#46546e;font-size:15px}details p{white-space:pre-wrap}summary{cursor:pointer;color:#23609f}.ref:target{background:#eef5ff}code{font-size:.84em}@media print{body{margin:0;padding:0;font-size:11pt}.ref{font-size:9pt}}</style></head><body><main>${html.join('\n')}</main></body></html>`
  }
}
