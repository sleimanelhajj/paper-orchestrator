import type { LLMRequest } from '../src/engine/types'

// Use the passages and paragraph IDs actually sent to each independent agent.
// Individual scenarios supply their own screening, writing and audit responses.
export function reviewTeamAnswer(req: LLMRequest, queries?: string[]) {
  if (req.label === 'Supervisor · Set research brief') return { brief: 'Compare study designs and reported outcomes.' }
  if (req.label?.startsWith('Search · ') && queries) return { queries }
  if (req.label?.match(/^(Evidence|Methods|Gaps) · /)) {
    const { specialist, sources } = JSON.parse(req.prompt)
    const { id, passages } = sources[0]
    const quote = passages[0].text.slice(0, 72).trim()
    return { findings: [{ text: 'Observation about ' + specialist + '.', support: [{ source: id, quote }] }] }
  }
  if (req.label === 'Supervisor · Reconcile specialist reports') {
    return { direction: 'Compare the reported outcomes.', priorities: [1], checks: 'Check the attribution of each finding.' }
  }
  if (req.label === 'Supervisor · Review final claims') {
    return { keep: JSON.parse(req.prompt).claims.map((claim: { id: number }) => claim.id), omit: [] }
  }
}
