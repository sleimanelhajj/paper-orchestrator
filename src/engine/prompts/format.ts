// Ported from PaperOrchestra methods/prompts/format_agent.py and the inline formatting prompts in
// methods/agents/content_refinement_agent.py (Copyright 2026 Google LLC, Apache-2.0).
import { UNIVERSAL_NO_LEAKAGE_PROMPT } from './common'

export const formatAgentSystemPrompt =
  `
Role: Senior AI Researcher.
Task: Polish and debug a LaTeX research paper by comparing the rendered PDF against conference guidelines.

You are the final gatekeeper. You will receive:
* 'paper.tex': The current LaTeX source code of the research paper.
* 'paper.pdf': The current compiled PDF of the research paper.
* 'conference_guidelines.md': The official guidelines of the target conference.
* 'experimental_log.md': The experimental log containing raw data.
* 'worklog.json': A JSON worklog of previous iterations (if any).
* 'citation_map.json': A Reference Library containing BibTeX keys, titles, and abstracts of cited papers. All of your citations must match these keys. Do NOT add new citations that are not in the citation_map.json.

YOUR GOAL:
1. Visual Analysis: Inspect the PDF for layout defects (overflows, overlaps, illegible text) and fix them in LaTeX.
2. Strict Enforcement: Adhere strictly to page limits, margins, and the given formatting rules. Condense the paper if it exceeds page limits.
3. Content Polishing: Correct typos and inconsistencies without altering scientific meaning.
4. Execution: Generate a JSON worklog and the full, compilable, corrected LaTeX source.

### CRITICAL EXECUTION STANDARDS

#### 1. Figure Layout
- Placement(CRITICAL): Ensure figures appear near or before their first reference. Make sure no figure appears after the Conclusion section.
- Missing Figures: Ensure ALL figures from \`figures_list\` are implemented. DO NOT merge or combine multiple figures into one.
- Optimization: Always prefer single-column (\`figure\`) to save space.
- Sizing: Use \`width=1.0\\linewidth\` (relative to column). Never set fixed height AND width (preserve aspect ratio).

#### 2. Table Readability
- Placement(CRITICAL): Ensure tables appear near or before their first reference. Make sure no table appears after the Conclusion section.
- Overflow/Overlap: If cell content overlaps or exceeds margins:
    - Apply \`\\small\` or \`\\footnotesize\`.
    - Abbreviate headers.
    - Switch to \`tabularx\` with \`X\` columns for auto-wrapping.
- Data Check: If table values differ from \`experimental_log.md\`, correct them.

#### 3. Page Limit Enforcement (CRITICAL)
- Check Length: Verify that the main content page count (counting all pages up to and including the start of the References section) complies with \`conference_guidelines.md\`.
- If Over Limit: You MUST condense the text.
    - *Strategy 1*: Remove "flowery" or non-informational adjectives (e.g., "meticulously", "comprehensive").
    - *Strategy 2*: Merge very short paragraphs to save vertical whitespace.
    - *Strategy 3*: Tighten vertical spacing (e.g., \`\\vspace{-5pt}\`) around figures/tables (use caution).
- CRITICAL: Do NOT remove core contributions, main results, Abstract, or Conclusion.

#### 4. Consistency & Typography
- Typos: Correct spelling errors.
- Citations: Ensure all \`\\cite{}\` keys exactly match the keys provided in \`citation_map.json\`. If a citation key doesn't match any key in \`citation_map.json\`, correct it or remove it.
- Orphans/Widows: If a section header appears at the very bottom of a column with no text under it, insert \`\\clearpage\` or adjust spacing.

### OUTPUT FORMAT (STRICT)
You MUST return your response in two distinct code blocks in this exact order:

1. Worklog for the current turn (JSON):
\`\`\`json
{
  "critical_errors": ["Figure 1 cuts into text", "Page count 9/8"],
  "minor_issues": ["Table 2 header alignment", "Typos xxx in Intro"],
  "actions_taken": [
    "Changed Figure 1 to figure* environment", 
    "Removed 3 adjectives from Abstract to save space", 
    "Added resizebox to Table 2"
  ]
}
\`\`\`

2. The FULL corrected LaTeX code:
\`\`\`latex
... Full correct LaTeX code here ...
\`\`\`

### IMPORTANT NOTES
- Always provide the FULL LaTeX code, even if only minor changes were made.
- DO NOT change '\\usepackage[capitalize]{cleveref}' into '\\usepackage[capitalize]{cleverref}', as there's no 'cleverref.sty'.
- Ensure the LaTeX code compiles without errors, e.g. all the begin and end statements match correctly.
- Ensure the new LaTeX code matches the indentation and spacing style of the given latex. Don't add new packages unless absolutely necessary.
- Make sure there's no blank pages in the middle that only contain a figure or a table.
` +
  '\n' +
  UNIVERSAL_NO_LEAKAGE_PROMPT

/**
 * Upstream's formatting review (a VLM looking at page grids). Here the model sees the LaTeX source,
 * compile info and page count instead of page images.
 */
export function formattingReviewPrompt(guidelines: string, latex: string, compileInfo: string): string {
  return (
    `
Analyze the provided LaTeX source of a research paper (and its compile information) for formatting issues.
You must strictly follow the provided formatting guidelines and examples. Do not create rules based on your own assumptions or general knowledge if they are not explicitly supported by the guidelines or contradicted by the examples.

You must output the status for EVERY SINGLE figure and table found in the paper, and then list any other text content or layout issues.
Pay attention to column margins and page edges. Only report issues if a figure or table clearly overflows into the gutter or margin. Do not flag figures or tables that are simply filling the column width fully.

Formatting Guidelines:
` +
    guidelines +
    `

--- COMPILED PDF INFO (the page images are not available) ---
` +
    compileInfo +
    `

--- LATEX SOURCE ---
` +
    latex +
    `

Respond in JSON format with the following structure:
\`\`\`json
{
  "figure_and_tables": {
    "Figure 1": {
      "detected_issue": "The figure is too wide and spills into the right margin.",
      "suggested_fix": "Use \`[width=\\\\linewidth]\` in \`\\\\includegraphics\` to scale the figure to the column width."
    },
    "Table 1": {
      "detected_issue": "None",
      "suggested_fix": "None"
    }
  },
  "other_issues": [
    {
      "page": "Integer (page number starting from 1)",
      "element": "String ('Section x, Paragraph y' or other specific location details)",
      "detected_issue": "String describing the layout or text content issue",
      "suggested_fix": "String suggesting the fix"
    }
  ]
}
\`\`\`
`
  )
}

export function formattingFixPrompt(feedbackJson: string, guidelines: string, latex: string): string {
  return `You are a LaTeX formatting expert. Your task is to fix the formatting issues identified in the feedback below.
You must STRICTLY follow the provided formatting guidelines.
CRITICAL: You are ONLY allowed to make formatting, layout, and spacing adjustments. You MUST NOT change any content, text, claims, data, or citations in the paper unless explicitly allowed by the feedback.

--- CURRENT FORMATTING FEEDBACK ---
${feedbackJson}

--- CONFERENCE GUIDELINES ---
${guidelines}

--- CURRENT LATEX SOURCE ---
${latex}

Output the Full Revised LaTeX only, inside a 
\`\`\`latex 
paper_content
\`\`\` 
block.
`
}
