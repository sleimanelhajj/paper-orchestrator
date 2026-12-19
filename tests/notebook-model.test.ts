import { describe, expect, it } from 'vitest'
import { markedText, relativeRects, sourceFor } from '../src/renderer/src/components/notebook-model'

describe('reader highlights', () => {
  it('stores page-relative highlights even when a selection touches the page edge', () => {
    const bounds = { left: 100, top: 60, width: 400, height: 200 }
    expect(relativeRects(bounds, [
      { left: 60, top: 110, width: 140, height: 50 },
      { left: 90, top: 280, width: 200, height: 50 }
    ])).toEqual([{ x: 0, y: .25, width: .25, height: .25 }])
    expect(sourceFor({ articleId: 'a', location: 'Page 3', text: 'Text' })).toEqual({ articleId: 'a', page: 3, quote: 'Text' })
    expect(sourceFor({ articleId: 'a', location: 'Abstract', text: 'Text' }).page).toBeUndefined()
  })
  it('does not duplicate or discard text when highlights intersect', () => {
    const text = 'hello x yz test hello'
    const chunks = markedText(text, ['x yz', 'yz test', 'hello'].map(quote => ({ quote, articleId: 'a' })))
    expect(chunks.map(c => c.text).join('')).toEqual(text)
    expect(chunks.filter(c => c.marked).map(c => c.text).join('')).toBe('x yz test')
  })
})
