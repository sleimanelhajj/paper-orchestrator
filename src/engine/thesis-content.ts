import type { Claim, Article, Passage } from '../shared/research'
import type { Chapter } from '../shared/studio'
import { canonicalDoi, publicationVenue } from './scholar'

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Claims are indexed with stable Library ids, even if the run folder moves.
 * Older catalogue entries did not store headings, so match only exact texts. */
export function asReviewChapter(claims: Claim[], articles: Article[], oldSections: unknown = []) {
  const headings = new Map<string,string>()
  if (Array.isArray(oldSections)) for (const s of oldSections) {
    if (typeof s?.heading !== 'string' || !Array.isArray(s.paragraphs)) continue
    for (const p of s.paragraphs) if (typeof p?.text === 'string') headings.set(clean(p.text), clean(s.heading))
  }
  const available = new Set(articles.map(a => a.id))
  const sources: Passage[] = []
  const lines: string[] = []
  let previous = '', legacy = false
  for (const claim of claims) {
    if (!claim.text.trim() || !claim.ids.length || claim.ids.some(id => !available.has(id)))
      throw new Error('A cited paper is missing from the Library. Check the original review before reusing it.')
    const heading = claim.heading || headings.get(clean(claim.text))
    if (heading && heading !== previous && !/^(literature review|related work)$/i.test(heading)) {
      lines.push('## ' + heading)
      previous = heading
    }
    const refs = claim.ids.flatMap(id => {
      const matched = claim.passages?.filter(p => p.articleId === id && p.text) ?? []
      if (!matched.length) {
        legacy = true
        matched.push({ articleId:id, location:'Original review · check citation', text:'' })
      }
      return matched.map(source=>{
        const index = sources.findIndex(p => p.articleId === id && p.location === source.location && p.text === source.text)
        return index < 0 ? sources.push(source) : index + 1
      })
    })
    lines.push(claim.text + ' [' + [...new Set(refs)].join(', ') + ']')
  }
  const body = lines.join('\n\n')
  if (!sources.length) throw new Error('No linked citations were found. Open the original report or run a new review.')
  if (body.length > 160000) throw new Error('This review exceeds the chapter size. Split it into separate chapters in Manuscript.')
  return { body, sources, legacy }
}

export interface ThesisBlock { type: 'chapter' | 'section' | 'subsection' | 'paragraph'; text: string; number: number }
export function thesisContent(chapters: Chapter[], articles: Article[]) {
  const cited = new Map<string, number>()
  const references: string[] = []
  const warnings = new Set<string>()
  const blocks: ThesisBlock[] = []
  const library = new Map(articles.map(a => [a.id,a]))
  if (!chapters.some(c => c.body.trim())) throw new Error('Write at least one chapter or use a saved review first.')
  function reference(source: Passage) {
    const article = library.get(source.articleId)
    if (!article) throw new Error('A cited paper is unavailable. Check your chapter sources before exporting.')
    if (!source.text) warnings.add('Some older citations have no stored quotation. Check the original papers.')
    const known = cited.get(article.id)
    if (known) return known
    if (!article.year || !article.authors.length) warnings.add('Check missing author or date information in References.')
    const doi = canonicalDoi(article.doi)
    const publication = [publicationVenue(article.venue), doi && 'https://doi.org/' + doi].filter(Boolean).join('. ')
    const line = [article.authors.join(', '), '(' + (article.year ?? 'n.d.') + ').', article.title.replace(/\.?$/, '.'), publication].filter(Boolean).join(' ')
    const n = references.length + 1
    cited.set(article.id, n)
    references.push('[' + n + '] ' + clean(line))
    return n
  }
  chapters.forEach((chapter, i) => {
    const number = i + 1
    const title = chapter.title.replace(/^chapter\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*[.:–-]?\s+/i, '').trim() || chapter.title
    blocks.push({ type:'chapter', text:title, number })
    if (!chapter.body.trim()) warnings.add('Empty chapters have a heading only.')
    for (const line of chapter.body.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
      const heading = /^(#{1,3})\s+(.+)$/.exec(line)
      if (heading && heading[2].toLowerCase() === title.toLowerCase()) continue
      const type = heading ? heading[1].length === 3 ? 'subsection' : 'section' : 'paragraph'
      const text = (heading?.[2] ?? line).replace(/(?:\[\d+(?:\s*,\s*\d+)*\][ \t]*)+/g, group => {
        if (!chapter.sources.length) {
          warnings.add('Check manually typed bracketed numbers. They have no linked sources.')
          return group
        }
        const ids = Array.from(group.matchAll(/\d+/g), m => {
          const source = chapter.sources[Number(m[0]) - 1]
          if (!source) throw new Error('Unmatched citation [' + m[0] + '] in “' + chapter.title + '”. Check the source numbers in Manuscript.')
          return reference(source)
        })
        return '[' + [...new Set(ids)].join(', ') + ']' + (group.endsWith(' ') ? ' ' : '')
      })
      blocks.push({ type, text, number })
    }
  })
  if (!references.length) warnings.add('No linked references were found. Check citations before submitting.')
  return { blocks, references, warnings: [...warnings] }
}
