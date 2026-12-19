import { describe, expect, it } from 'vitest'
import type { Article } from '../src/shared/research'
import { documentPath, inScope, pageNumbers, searchArticles, sortedArticles } from '../src/renderer/src/components/library-model'

function paper(change: Partial<Article> = {}): Article {
  return {
    id: 'a', title: 'Evaluation of study designs', authors: ['Álvarez', 'Wilson'], year: 2024,
    doi: '10.1234/abcd', venue: 'Test Journal', abstract: 'Abstract', file: 'C:\\papers\\Article 1.pdf',
    access: 'Full text', origin: 'web', projects: ['p', 'q'], starred: false, addedAt: 100,
    runs: [{ id: 'r', title: 'Methods report', projectId: 'p' }, { id: 's', title: 'Transport comparisons', projectId: 'q' }],
    ...change
  }
}

describe('research library grid', () => {
  it('matches terms across authors, DOI, year and runs but only uses this project’s run titles', () => {
    const a = paper()
    expect(searchArticles([a], 'p', 'alvarez 2024 methods 10.1234/abcd')).toEqual([a])
    expect(searchArticles([a], 'p', 'transport')).toEqual([])
    expect(searchArticles([a], 'q', 'transport')).toEqual([a])
    expect(searchArticles([a], 'q', 'journal designs')).toEqual([a])
  })

  it('counts partial, missing and abstract records as needing full text, including moved copies', () => {
    for (const a of [paper({ file: undefined }), paper({ access: 'Partial text' }), paper({ access: 'Missing' }), paper({ access: 'Abstract only' })]) {
      expect(inScope(a, 'full')).toBe(false)
      expect(inScope(a, 'needs')).toBe(true)
    }
    expect(inScope(paper(), 'full')).toBe(true)
    expect(inScope(paper({ file: 'C:\\papers\\paper.txt' }), 'full')).toBe(true)
  })

  it('filters stars and sorts by year, title and date without reordering the project', () => {
    const a = paper()
    const b = paper({ title: 'Alpha', id: 'b', year: null, starred: true, addedAt: 200 })
    const original = [a, b]
    expect(sortedArticles(original, 'starred', 'title')).toEqual([b])
    expect(sortedArticles(original, 'all', 'title')).toEqual([b, a])
    expect(sortedArticles(original, 'all', 'recent')).toEqual([b, a])
    expect(sortedArticles(original, 'all', 'published')).toEqual([a, b])
    expect(original).toEqual([a, b])
  })

  it('keeps all small page ranges and both ends plus current page of long ranges', () => {
    expect(pageNumbers(1, 1)).toEqual([1])
    expect(pageNumbers(2, 4)).toEqual([1, 2, 3, 4])
    expect(pageNumbers(1, 16)).toEqual([1, 2, 3, 4, 5, null, 16])
    expect(pageNumbers(8, 16)).toEqual([1, null, 7, 8, 9, null, 16])
    expect(pageNumbers(16, 16)).toEqual([1, null, 12, 13, 14, 15, 16])
  })

  it('rejects shell targets and relative paths', () => {
    for (const file of ['relative.pdf', 'papers/one.txt', 'https://site.invalid/doc.pdf', '//host/public.doc.pdf',
      '\\\\host\\file.pdf', 'C:\\paper.pdf.lnk', 'C:\\x.pdf:stream.txt', 'C:\\files\\..\\file.txt'])
      expect(documentPath(file)).toBeUndefined()
    expect(documentPath('D:\\Thesis\\Results.PDF')).toBe('D:\\Thesis\\Results.PDF')
    expect(documentPath('/home/example/file.txt')).toBe('/home/example/file.txt')
  })
})
