import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { PeerReport } from '../src/shared/peer'

// Server rendering has no scrollable viewport.
vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useLayoutEffect: react.useEffect }
})
vi.stubGlobal('React', React)
const { default: ReportView } = await import('../src/renderer/src/components/PeerReportView')
afterAll(() => vi.unstubAllGlobals())

const report: PeerReport = {
  id: 'report-id', projectId: 'study', createdAt: 1, screened: 12, focus: 'Audit',
  draft: { name: 'Draft', terms: [], truncated: false, pages: [
    { number: 1, label: 'Page 1', text: 'Cover' },
    { number: 4, label: 'Page 4', text: 'Our contribution is <strong>new</strong> here.' }
  ] },
  reviewers: { novelty: 'chatgpt', methods: 'claude', claims: 'claude' },
  queries: ['methods'], search: [{ index: 'Example', term: 'methods', found: 0, error: 'Timed out' }],
  opinions: [
    { reviewer: 'methods', model: 'Example', provider: 'claude', error: 'Unavailable', discarded: 0, findings: [] },
    { reviewer: 'novelty', model: 'Example', provider: 'chatgpt', discarded: 1, findings: [
      { page: 4, quote: 'is <strong>new</strong>', severity: 'major', issue: 'Check priority', action: 'Compare settings',
        comparison: { paper: 1, quote: 'We tested the design.', location: 'Page 9', overlap: 'Shared method', difference: 'New population', verdict: 'close' } }
    ] }
  ],
  prior: [{ title: 'Earlier evidence', year: 2022, origin: 'Test', doi: '10.1000/example', passages: [] }]
}
const render = (input: PeerReport): string => renderToStaticMarkup(React.createElement(ReportView, { report: input }))

describe('review report', () => {
  it('selects the exact page and quotes manuscript text as content, with prior evidence', () => {
    const html = render(report)
    expect(html).toContain('Our contribution <mark>is &lt;strong&gt;new&lt;/strong&gt;</mark> here.')
    expect(html).toContain('Possible close match')
    expect(html).toContain('Earlier evidence')
    expect(html).toContain('We tested the design.<cite>Page 9</cite>')
    expect(html).toContain('10.1000/example')
    expect(html).toContain('Shared method')
    expect(html).toContain('New population')
  })
  it('exposes reviewer and search failures and does not imply novelty from missing evidence', () => {
    const html = render(report)
    expect(html).toContain('Methods reviewer (Claude) failed. Unavailable')
    expect(html).toContain('Some public searches failed')
    expect(html).toContain('Timed out')
    const limited = render({ ...report, prior: [], opinions: [], queries: [], search: [] })
    expect(limited).toContain('Novelty remains unconfirmed')
    expect(limited).toContain('Project papers only')
    expect(limited).not.toContain('<mark>')
  })
})
