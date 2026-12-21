import type { ReviewOptions } from './ipc'

export type ReviewFormat = NonNullable<ReviewOptions['reviewFormat']>
export const formats: Record<ReviewFormat, { title: string; hint: string }> = {
  review: { title: 'Standalone review', hint: 'Answer the question and compare the evidence by theme.' },
  paper: { title: 'Paper section', hint: 'Write a concise related work section that positions your paper.' },
  thesis: { title: 'Thesis chapter', hint: 'Plan themes, compare studies and explain where the evidence leaves a gap. Reuse the result in Write paper → Thesis.' }
}

// A clear request in the prompt can choose a starting format. The manual choice always wins.
export function suggestedFormat(topic: string): ReviewFormat {
  if (/\b(?:for|of|in|from)\s+(?:(?:my|a|the|our|this|an?|doctoral|bachelor'?s?|master'?s?|ph\.?d\.?)\s+){0,4}(?:thesis|dissertation)\b|\b(?:thesis|dissertation)\s+(?:literature review|chapter)\b/i.test(topic)) return 'thesis'
  if (/\brelated[- ]work section\b|\bfor (?:my|our|this|a|the) (?:research |journal |conference )?(?:paper|manuscript|article)\b/i.test(topic)) return 'paper'
  return 'review'
}
