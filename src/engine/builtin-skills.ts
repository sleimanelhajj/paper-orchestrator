// Condensed adaptations for the existing pipeline. See resources/skill-notices.txt.
export const builtInSkills = [
  {
    id: 'builtin-thesis-writing',
    name: 'Thesis Writing',
    author: 'santifs',
    description: 'Plan the argument and connect each claim to evidence. Keep results separate from interpretation.',
    instructions: `Start by identifying the question, scope and available evidence. Give each section a purpose in answering that question. Follow the requested template and output format.

For a thesis, connect the question and research gap to a chapter plan covering prior work, methods, findings, discussion and conclusion. For a shorter paper, fit the same reasoning into its existing sections. Map each planned claim to the supplied source, analysis, table or figure. Flag gaps without inventing details.

For a review, organize studies around shared questions and disagreements. Compare methods, populations and limitations, then explain which conclusions the evidence supports and which remain open.

Build each paragraph around one claim, its evidence and its significance. Keep results factual. Reserve explanations and alternative interpretations for discussion. Check that the conclusion answers the initial question within the limits of the data.`
  },
  {
    id: 'builtin-academic-humanizer',
    name: 'Academic Humanizer',
    author: 'AIScientists-Dev',
    description: 'Tighten scholarly prose while preserving numbers, formulas, technical terms and citations.',
    instructions: `After organizing the evidence, silently edit the prose for clarity. Match the author’s language, disciplinary vocabulary and venue. Replace generic openings, inflated claims, vague intensifiers and repetitive transitions with specific statements. Split tangled sentences where that clarifies the reasoning.

Use verbs that reflect the study design and preserve meaningful uncertainty. Keep each attribution next to the claim it supports. Do not imply causation from association or invent evidence to make a sentence more vivid.

During this wording pass, preserve every number, unit, formula, result, technical term, citation, source ID, quotation, label, reference, LaTeX command and disclosure exactly. Check these against the draft before returning the requested output. Omit editing notes.`
  }
]

export const builtin = (id: string): typeof builtInSkills[number] | undefined => builtInSkills.find(s => s.id === id)
