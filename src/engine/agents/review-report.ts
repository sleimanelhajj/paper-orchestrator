import { INDEX_NAMES } from '../../shared/indexes'
import type { ReviewOptions } from '../../shared/ipc'
import { evidenceSummary, type Evidence } from '../evidence'
import type { ScholarPaper } from '../scholar'

export interface ReviewSection {
  heading: string
  paragraphs: { text: string; sources: number[] }[]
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
  if (p.doi && /^10\.\d+\/\S+$/.test(p.doi)) return 'https://doi.org/' + p.doi.split('/').map(encodeURIComponent).join('/')
  if (p.arxivId) return 'https://arxiv.org/abs/' + encodeURIComponent(p.arxivId)
  if (p.pmid && /^\d+$/.test(p.pmid)) return 'https://pubmed.ncbi.nlm.nih.gov/' + p.pmid + '/'
  if (p.ericId && /^E[JD]\d+$/.test(p.ericId)) return 'https://eric.ed.gov/?id=' + p.ericId
  if (p.pmcid && /^PMC\d+$/.test(p.pmcid)) return 'https://pmc.ncbi.nlm.nih.gov/articles/' + p.pmcid + '/'
  return 'https://www.semanticscholar.org/search?q=' + encodeURIComponent(p.title)
}

export function renderReview(input: ReviewOptions, sections: ReviewSection[], sources: Source[], queries: Query[]): { html: string; markdown: string } {
  const used = new Set(sections.flatMap(s => s.paragraphs.flatMap(p => p.sources)))
  const range = (input.fromYear ? 'From ' + input.fromYear + ' ' : '') + 'through ' + input.researchCutoff
  const n = (label: Evidence['label']): number => sources.filter(s => s.evidence.label === label).length
  const note = [used.size + ' cited', sources.length + ' selected', n('Full text') + ' full text', n('Partial text') + ' partial text',
    n('Abstract only') + ' abstract only'].join(' · ') + '. Web search ' + range +
    (input.openAccessOnly ? ', open access only' : '') + (input.fullTextOnly ? '. Complete text required' : '') +
    (input.thorough ? '. Thorough review' : '') + '. Review the original papers before relying on these findings.' +
    (sources.some(s => s.paper.source === 'local') ? ' Attached PDFs are outside web filters. Check their bibliographic details.' : '')
  const longPrompt = input.topic.length > 160 || input.topic.includes('\n')
  const title = longPrompt ? 'Literature review' : input.topic
  const scope = [longPrompt ? input.topic : '', input.focus].filter(Boolean).join('\n')
  const markdown = ['# ' + md(title), md(note)]
  const html = [`<header><small>Paper Orchestrator &nbsp; / &nbsp; Literature review</small><h1>${escape(title)}</h1><p>${escape(note)}</p></header>`]
  if (scope) {
    html.push(`<details><summary>Review prompt</summary><p>${escape(scope)}</p></details>`)
    markdown.push('**Scope** ' + md(scope))
  }
  for (const s of sections) {
    html.push(`<h2>${escape(s.heading)}</h2>`)
    markdown.push('## ' + md(s.heading))
    for (const p of s.paragraphs) {
      html.push(`<p>${escape(p.text)} ${p.sources.map(n => `<a href="#ref-${n}">[${n}]</a>`).join(' ')}</p>`)
      markdown.push(md(p.text) + ' ' + p.sources.map(n => `[${n}]`).join(' '))
    }
  }
  for (const title of ['References', 'Additional reading']) {
    const list = sources.filter(s => used.has(s.id) === (title === 'References'))
    if (!list.length) continue
    html.push(`<h2>${title}</h2>`)
    markdown.push('## ' + title)
    for (const { id, paper: p, key, evidence } of list) {
      const file = evidence.file?.split('/').map(encodeURIComponent).join('/')
      const url = p.source === 'local' && file ? file : sourceLink(p)
      const label = evidenceSummary(evidence)
      const open = file?.endsWith('.txt') ? 'Open article text' : 'Open PDF'
      const pdf = file ? ' · <a href="' + escape(file) + '">' + open + '</a>' : ''
      const found = p.foundIn?.map(id => INDEX_NAMES[id]).filter(Boolean).join(', ')
      const byline = [p.authors.slice(0, 5).join(', ') + (p.authors.length > 5 ? ' et al.' : ''), p.venue, p.year || p.publicationDate, p.doi, found && 'Found in ' + found].filter(Boolean).join(' · ')
      html.push(`<p id="ref-${id}" class="ref">[${id}] <a href="${escape(url)}" rel="noreferrer">${escape(p.title)}</a><br>${escape(byline)} · <code>${escape(key)}</code><br><strong>${escape(label)}</strong>${pdf}</p>`)
      markdown.push(`[${id}] [${md(p.title)}](<${url}>) — ${md(byline)} · ${md(key)} · **${md(label)}**${file ? ' · [' + open + '](<' + file + '>)' : ''}`)
    }
  }
  html.push('<h2>Search record</h2>')
  markdown.push('## Search record')
  for (const q of queries) {
    const detail = q.query + ' · ' + (q.failed ? 'search failed' : q.eligible + ' eligible before deduplication')
    html.push(`<p class="ref">${escape(detail)}</p>`)
    markdown.push('- ' + md(detail))
  }
  return {
    markdown: markdown.join('\n\n') + '\n',
    html: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'"><title>${escape(title)}</title>
<style>body{color:#202e45;max-width:44rem;margin:3rem auto;padding:0 5%;font:18px/1.65 Georgia,serif;overflow-wrap:anywhere}header{border-bottom:1px solid #a8bcd4;padding-bottom:1rem}small{font:bold .8rem system-ui;color:#22578c;letter-spacing:.1em;text-transform:uppercase}h1,h2{line-height:1.15;text-wrap:balance}h2{margin-top:2rem;break-after:avoid}a{color:#175895;text-underline-offset:.16em}header p,.ref{color:#435974;font:15px/1.65 system-ui}.ref{break-inside:avoid}details{margin:1rem 0;color:#46546e;font-size:15px}details p{white-space:pre-wrap}summary{cursor:pointer;color:#23609f}.ref:target{background:#eef5ff}code{font-size:.84em}@media print{body{margin:0;padding:0;font-size:11pt}.ref{font-size:9pt}}</style></head><body><main>${html.join('\n')}</main></body></html>`
  }
}
