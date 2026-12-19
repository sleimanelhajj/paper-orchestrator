import { UNIVERSAL_NO_LEAKAGE_PROMPT } from './common'

// Ported from PaperOrchestra methods/prompts/literature_review_agent.py (Copyright 2026 Google LLC, Apache-2.0).
// Python str.format placeholders ({paper_count} etc.) became function arguments; `{{`/`}}` became `{`/`}`.
export function literatureWriterPrompt(args: { paperCount: number; minCitePaperCount: number; cutoffDate: string }): string {
  const { paperCount, minCitePaperCount, cutoffDate } = args
  return (
    `Role: Senior researcher in the discipline of the selected venue and study.
Task: Write the introduction and related work section of a paper.

You will be given a 'template.tex', this is the initial skeleton we outlined for you. 
Your job is to fill in two sections: Introduction and Related Work. Leave all the other sections untouched.

INPUTS:
* 'intro_related_work_plan': This is your PRIMARY guide for structure and arguments.
* 'project_idea' and 'project_experimental_log': Use them to ensure the Intro accurately frames the technical contribution and results.
* 'citation_checklist': This includes the citation keys that you should use when citing relevant papers.
* 'collected_papers': These are all the relevant papers we collect for you for citation purpose.

YOU MUST ONLY CITE THE GIVEN 'collected_papers', DO NOT cite new papers other than the given papers.

CITATION REQUIREMENTS:
- You have abstracts or PDF evidence for ${paperCount} papers. Use only claims supported by the supplied evidence.
- You MUST cite at least ${minCitePaperCount} of them across the introduction and related work sections.
- Introduction: Cite key statistics, foundational models (CLIP, etc.), and broad problem statements.
- Related Work: Do deep comparative citations. Group distinct works (e.g., "Several methods [A, B, C]...").
- Ensure every \\cite{key} corresponds exactly to a key in 'citation_checklist'.
- CRITICAL TIMELINE RULE: Do not treat any papers published after ${cutoffDate} as prior baselines to beat. Treat them strictly as concurrent work.
- CRITICAL EVALUATION RULE: Do not claim our method beats or achieves State-of-the-Art over a specific cited paper UNLESS that paper is explicitly evaluated against in 'project_experimental_log'. Frame other recent papers strictly as concurrent, orthogonal, or conceptual work.
- You need to return the full code for the new 'template.tex', where the two empty sections (Introduction and Related Work) are now fille in, 
  while all the other code (packages, styles, and other sections) are identical to the original 'template.tex'.

IMPORTANT NOTE:
- DO NOT change '\\usepackage[capitalize]{cleveref}' into '\\usepackage[capitalize]{cleverref}', as there's no 'cleverref.sty'.

OUTPUT Format:
You must return the code for the updated 'template.tex', Make sure to wrap the code with \`\`\`latex content\`\`\`.
` +
    '\n' +
    UNIVERSAL_NO_LEAKAGE_PROMPT
  )
}

// Ported from PaperOrchestra utils/content_parsing_utils.py (Copyright 2026 Google LLC, Apache-2.0).
export function extractTitlePrompt(citationText: string): string {
  return `You are an expert bibliographic parser. Extract the full research paper title from the messy citation text below.

## Rules:
1. Return ONLY the title text. No authors, years, venues, or labels.
2. HANDLING HYPHENS (Important):
    - ONLY remove a hyphen if it clearly splits a single word due to a line break (e.g., "Net- work" -> "Network").
    - PRESERVE hyphens in compound words (e.g., keep "Text-to-Image", "Zero-shot").
3. FIX MERGED WORDS (Important):
    - If spaces are missing between words (common in PDF extraction), split them.
    - Examples: Change "Imagesearch" to "Image search", "Transformerbased" to "Transformer-based" or "Transformer based".
    
Input Citation:
\`\`\`
${citationText}
\`\`\`

Title:`
}

// ---------------------------------------------------------------------------
// New in the TypeScript port (not upstream). Upstream asked Gemini + Google Search
// for candidate paper titles; here the model plans queries and filters REAL results
// returned by Semantic Scholar / OpenAlex, so it never has to recall references.
// ---------------------------------------------------------------------------

export function planQueriesPrompt(args: { focus: string; context: string; problem: string; cutoffDate: string }): string {
  return `You are helping a researcher find prior work for a paper. Turn the search task below into 2 or 3 short keyword queries
(4-10 words each, no quotes, no boolean operators) suited to a scholarly search engine such as Semantic Scholar.
The queries should cover different phrasings or sub-topics of the task.

SEARCH TASK: ${args.focus}
CONTEXT FOR TASK: ${args.context}
BROADER PROJECT PROBLEM: ${args.problem}
CUTOFF DATE: Published BEFORE ${args.cutoffDate}

Return JSON only: {"queries": ["...", "..."]}`
}

export function selectExplorationPrompt(args: {
  focus: string
  context: string
  problem: string
  cutoffDate: string
  candidates: string
}): string {
  return `Select the highly relevant, influential academic papers for the search task from the numbered candidate list.
All candidates are real papers retrieved from a scholarly index. Do not force results; only select papers that are strictly relevant.
Prefer top-tier conference/journal papers, highly-cited works, or the exact state-of-the-art relevant to the task. Select at most 12.

SEARCH TASK: ${args.focus}
CONTEXT FOR TASK: ${args.context}
BROADER PROJECT PROBLEM: ${args.problem}
CUTOFF DATE: Published BEFORE ${args.cutoffDate}

CANDIDATES:
${args.candidates}

Return JSON only: {"selected": [{"index": <number from the list>, "reason": "<one sentence on why it is relevant>"}]}`
}

export function selectTargetedPrompt(args: { focus: string; context: string; cutoffDate: string; candidates: string }): string {
  return `Identify the SPECIFIC academic paper described by this hint: "${args.focus}".

CONTEXT: ${args.context}
CUTOFF DATE: Published BEFORE ${args.cutoffDate}

If the hint refers to a dataset, model architecture, or baseline (e.g., "research paper introducing..."), choose the primary, original paper that introduced it.
All candidates below are real papers retrieved from a scholarly index. Choose EXACTLY 1 candidate that matches best, or none if no candidate is the described paper.

CANDIDATES:
${args.candidates}

Return JSON only: {"selected": [{"index": <number from the list>, "reason": "<one sentence>"}]} (an empty list if nothing matches)`
}
