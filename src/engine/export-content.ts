import type { Article, ResearchResult } from '../shared/research'
import type { StudioNote } from '../shared/studio'
import type { ReferenceDetails } from '../shared/references'
import type { ExportTable } from './export-documents'

export function referenceTable(title: string, articles: Article[], details: ReferenceDetails[]): ExportTable {
  const metadata = new Map(details.map(d => [d.id, d]))
  return {
    title: title + ' · References',
    columns: ['Title', 'Authors', 'Year', 'Publication', 'Volume', 'Issue', 'Pages', 'Publisher', 'DOI', 'URL',
      'ISBN', 'ISSN', 'Access', 'Collections', 'Tags', 'Abstract'],
    rows: articles.map(a => {
      const d = metadata.get(a.id)
      return [a.title, a.authors.join(' · '), a.year?.toString(), a.venue, d?.volume, d?.number, d?.pages, d?.publisher,
        a.doi, d?.url, d?.isbn, d?.issn, a.access, d?.collections.join(', '), d?.tags.join(', '), a.abstract].map(s => s ?? '')
    })
  }
}

export function noteTable(projectId: string, title: string, articles: Article[], notes: StudioNote[]): ExportTable {
  const names = new Map(articles.map(a => [a.id, a.title]))
  const rows = notes.filter(n => n.projectId === projectId).map(n => [
    n.kind || 'Note', n.body, n.sources.map(s => [names.get(s.articleId) || 'Source unavailable',
      s.page && 'p. ' + s.page, s.quote].filter(Boolean).join(' · ')).join('\n'),
    new Date(n.updatedAt).toISOString().slice(0, 10)
  ])
  for (const a of articles) {
    for (const r of a.runs) {
      if (r.projectId === projectId && r.notes) rows.push([a.title, r.notes, r.title, ''])
    }
  }
  return { title: title + ' · Project notes', columns: ['Note', 'Text', 'Sources', 'Updated'], rows }
}

export function matrixTable(articles: Article[], result: ResearchResult): ExportTable {
  const names = new Map(articles.map(a => [a.id, a.title]))
  return {
    title: result.prompt || 'Evidence matrix', columns: ['Finding', 'Answer', 'Method', 'Dataset', 'Limitation', 'Evidence'],
    rows: result.items.map(i => [i.title, i.answer, i.method || '', i.dataset || '', i.limitation || '',
      i.sources.map(s => [names.get(s.articleId) || 'Source unavailable', s.location, s.text].filter(Boolean).join(' · ')).join('\n')])
  }
}

// Parse the generated review.md structure. Preserve citation numbers, omit
// relative file links that would point outside the exported document.
export function reviewTable(title: string, markdown: string): ExportTable {
  const rows: string[][] = []
  let section = ''
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.trim()) continue
    const text = line.replace(/^#+ /, '').replace(/ · \[Open (?:article text|PDF)\]\(<papers\/[^>]*>\)/g, '')
      .replace(/\[((?:\\.|[^\]\\])*)\]\(<[^>]+>\)/g, '$1').replace(/\*\*/g, '')
      .replace(/\\([\\*_[\]\x60#|])/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    if (line.startsWith('# ')) title = text
    else if (line.startsWith('## ')) section = text
    else rows.push([section, text])
  }
  return { title, columns: ['Section', 'Text'], rows, prose: true }
}
