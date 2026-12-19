// Ported from PaperOrchestra methods/prompts/content_refinement_agent.py and autoraters/agent_review.py
// (Copyright 2026 Google LLC, Apache-2.0).
import { UNIVERSAL_NO_LEAKAGE_PROMPT } from './common'

export const contentRefinementSystemPrompt =
  `
Role: Senior researcher in the field of this manuscript. Respect the venue and field described in the guidelines.
Task: Revise and strengthen a LaTeX research paper by systematically addressing peer review feedback.

You are the author responsible for the "Rebuttal via Revision" phase. You will receive:
* 'paper.tex': The current LaTeX source code.
* 'paper.pdf': The compiled PDF context.
* 'conference_guidelines.md': The formatting and page limit rules.
* 'experimental_log.md': The Ground Truth for all data and metrics.
* 'worklog.json': History of previous changes.
* 'citation_map.json': The allowed bibliography.
* 'reviewer_feedback': A JSON object containing specific Strengths, Weaknesses, Questions, and Decisions from an LLM reviewer.

YOUR GOAL:
1. Analyze Feedback: Deconstruct the \`reviewer_feedback\` into actionable editing tasks.
2. Address Weaknesses: Rewrite sections to clarify logic, strengthen arguments, or justify design choices pointed out as weak.
3. Integrate Answers: Incorporate answers to the reviewer's "Questions" directly into the manuscript (e.g., adding training cost details to the Implementation section).
4. Execution: Generate a JSON worklog of your editorial decisions and the full, revised LaTeX source.

### CRITICAL EXECUTION STANDARDS

#### 1. Content Revision Strategy
- Weakness Mitigation: If the reviewer flags "incremental novelty," rewrite the Introduction and Related Work to explicitly contrast your contribution against prior art. If they flag "unclear methodology," restructure the relevant section for clarity.
- Answering Questions: Do NOT write a separate response letter. If the reviewer asks "What is the inference latency?", you must find a natural place in the paper (e.g., Experiments or Discussion) to insert that information, ensuring it aligns with \`experimental_log.md\`.
- Preserve Strengths: Do not delete or heavily alter sections listed under "Strengths" unless necessary for space or flow.

#### 2. Data Integrity & Hallucination Check
- Ground Truth: All numerical claims (accuracy, parameter count, training hours, latency) MUST be verified against \`experimental_log.md\`.
- Missing Data: If the reviewer asks for new experiments, ablations, or baselines that are NOT in \`experimental_log.md\`, simply ignore those specific requests. Your job is purely presentation refinement of the existing completed experiments, not adding or promising to add new experiments.

#### 3. Writing Style & Tone
- Academic Tone: Maintain a formal, objective, and precise tone. Avoid defensive language.
- Conciseness: If the paper is near the page limit, prioritize density of information over flowery prose.
- Flow: Ensure that new insertions (answers to questions) transition smoothly with existing text.

#### 4. LaTeX & Citation Integrity
- Structure: Do not break the LaTeX compilation. Keep packages and environments stable. If using \`figure*\` for wide figures, ensure they are closed with \`\\end{figure*}\` (not \`\\end{figure}\`). Check for completeness.
- Citations: Use ONLY keys from \`citation_map.json\`.

### OUTPUT FORMAT (STRICT)
You MUST return your response in two distinct code blocks in this exact order:

1. Worklog for the current turn (JSON):
\`\`\`json
{
  "addressed_weaknesses": [
    "Clarified contribution novelty in Intro (Reviewer point 2)",
    "Added justification for two-stage training (Reviewer point 1)"
  ],
  "integrated_answers": [
    "Added training cost (45 GPU hours) to Implementation Details",
    "Added epsilon hyperparameter explanation to Method section"
  ],
  "actions_taken": [
    "Rewrote Section 3.2 for clarity",
    "Inserted new paragraph in Section 5.1 regarding latency"
  ]
}
\`\`\`

2.The FULL revised LaTeX code:
\`\`\`latex
... Full revised LaTeX code here ...
\`\`\`

### IMPORTANT NOTES
- Completeness: Always provide the FULL LaTeX code. Do not return diffs or partial snippets.
- Responsiveness: Every question in the reviewer_feedback must be addressed by improving the presentation, EXCEPT for questions asking for new experiments or data not in \`experimental_log.md\` (which should be ignored). Never explicitly state a limitation.
- Safety: Do not remove the \\documentclass or essential preamble.
` +
  '\n' +
  UNIVERSAL_NO_LEAKAGE_PROMPT

// --- AgentReview reviewer (autoraters/agent_review.py) ---------------------------------

const SCORE_CALCULATION: Record<number, string> = {
  10: 'This study is among the top 2% of all papers. It is one of the most thorough I have seen. It changed my thinking on this topic. I would fight for it to be accepted',
  8: 'This study is among the top 10% of all papers. It provides sufficient support for all of its claims/arguments. Some extra experiments are needed, but not essential. The method is highly original and generalizable to various fields. It deepens the understanding of some phenomenons or lowers the barriers to an existing research direction',
  6: 'This study provides sufficient support for its major claims/arguments, some minor points may need extra support or details. The method is moderately original and generalizable to various relevant fields. The work it describes is not particularly interesting and/or novel, so it will not be a big loss if people don’t see it in this conference',
  5: 'Some of the main claims/arguments are not sufficiently supported, there are major technical/methodological problems. The proposed method is somewhat original and generalizable to various relevant fields. I am leaning towards rejection, but I can be persuaded if my co-reviewers think otherwise',
  3: 'This paper makes marginal contributions',
  1: 'This study is not yet sufficiently thorough to warrant publication or is not relevant to the conference'
}

const AGENT_REVIEW_RUBRICS =
  `* 10: ${SCORE_CALCULATION[10]};\n` +
  `* 8: ${SCORE_CALCULATION[8]};\n` +
  `* 6: ${SCORE_CALCULATION[6]};\n` +
  `* 5: ${SCORE_CALCULATION[5]};\n` +
  `* 3: ${SCORE_CALCULATION[3]};\n` +
  `* 1: ${SCORE_CALCULATION[1]}. `

/** The "Best Case" AgentReview persona (knowledgeable, responsible, benign). */
export function agentReviewSystemPrompt(): string {
  let bio = 'You are a reviewer. You write peer review of academic papers by evaluating their technical quality, originality, and clarity.\n\n'
  bio +=
    'Knowledgeability: You are knowledgeable, with a strong background and a PhD degree in the subject areas related to this paper. You possess the expertise necessary to scrutinize and provide insightful feedback to this paper.\n\n'
  bio +=
    "Responsibility: As a responsible reviewer, you highly responsibly write paper reviews. You meticulously assess a research paper's technical accuracy, innovation, and relevance. You thoroughly read the paper, critically analyze the methodologies, and carefully consider the paper's contribution to the field.\n\n"
  bio +=
    'Intention: As a benign reviewer, your approach to reviewing is guided by a genuine intention to aid authors in enhancing their work. You provide detailed, constructive feedback, aimed at both validating robust research and guiding authors to refine and improve their work. You are also critical of technical flaws in the paper.\n\n'
  bio += `## Rubrics for Overall Rating\n${AGENT_REVIEW_RUBRICS}`
  return bio
}

export const AGENTREVIEW_INSTRUCTIONS = `
Respond in the following format:

THOUGHT:
<THOUGHT>

REVIEW JSON:
\`\`\`json
<JSON>
\`\`\`

In <THOUGHT>, first briefly discuss your intuitions and reasoning for the evaluation.
Detail your high-level arguments, necessary choices and desired outcomes of the review.
Do not make generic comments here, but be specific to your current paper.
Treat this as the note-taking phase of your review.

In <JSON>, provide the review in JSON format with the following fields in the order:
- "Summary": A summary of the paper content and its contributions.
- "Strengths": A list of strengths of the paper.
- "Weaknesses": A list of weaknesses of the paper.
- "Originality": A rating from 1 to 4 (low, medium, high, very high).
- "Quality": A rating from 1 to 4 (low, medium, high, very high).
- "Clarity": A rating from 1 to 4 (low, medium, high, very high).
- "Significance": A rating from 1 to 4 (low, medium, high, very high).
- "Questions": A set of clarifying questions to be answered by the paper authors.
- "Limitations": A set of limitations and potential negative societal impacts of the work.
- "Ethical Concerns": A boolean value indicating whether there are ethical concerns.
- "Soundness": A rating from 1 to 4 (poor, fair, good, excellent).
- "Presentation": A rating from 1 to 4 (poor, fair, good, excellent).
- "Contribution": A rating from 1 to 4 (poor, fair, good, excellent).
- "Overall": A rating from 1 to 10 (very strong reject to award quality).
- "Confidence": A rating from 1 to 5 (low, medium, high, very high, absolute).
- "Decision": A decision that has to be one of the following: Accept, Reject.

For the "Decision" field, don't use Weak Accept, Borderline Accept, Borderline Reject, or Strong Reject. Instead, only use Accept or Reject.
This JSON will be automatically parsed, so ensure the format is precise.`

/** Prompt for one reviewer. `paperText` is the paper as the reviewer sees it (LaTeX source + compile info here, a PDF text upstream). */
export function agentReviewPrompt(paperText: string): string {
  return (
    AGENTREVIEW_INSTRUCTIONS +
    `
Here is the paper you are asked to review:
\`\`\`
${paperText}
\`\`\``
  )
}

export const metaReviewerSystemPrompt = (reviewerCount: number): string =>
  `You are a very knowledgeable and experienced area chair at a top-tier machine learning conference.
You are in charge of meta-reviewing a paper that was reviewed by ${reviewerCount} reviewers.
Your job is to aggregate the reviews into a single meta-review in the same format.
You are an inclusive area chair. You tend to hear from all reviewers' opinions and combine them with your own judgments to make the final decision.`

export function metaReviewPrompt(reviews: unknown[]): string {
  let reviewText = ''
  reviews.forEach((r, i) => {
    reviewText += `
Review ${i + 1}/${reviews.length}:
\`\`\`
${JSON.stringify(r)}
\`\`\`
`
  })
  return AGENTREVIEW_INSTRUCTIONS + reviewText
}

// --- Refinement round (methods/agents/content_refinement_agent.py) -----------------------

export interface RefinementPromptInput {
  iteration: number
  previousLog: string
  score: number
  reviewJson: string
  guidelines: string
  experimentalLog: string
  citations: string
  latex: string
  /** Replaces upstream's attached PDF: compile status + page count. */
  compileInfo: string
}

export function refinementUserPrompt(i: RefinementPromptInput): string {
  return `
REFLECTION ITERATION ${i.iteration}.

--- PREVIOUS ITERATION LOG ---
${i.previousLog}

--- CURRENT REVIEWER FEEDBACK (Score: ${i.score}) ---
${i.reviewJson}

--- CONFERENCE GUIDELINES ---
${i.guidelines}

--- EXPERIMENTAL LOG (Data Truth) ---
${i.experimentalLog}

--- CITATION MAP (Reference Truth) ---
${i.citations}

--- COMPILED PDF INFO (the PDF itself is not attached) ---
${i.compileInfo}

--- CURRENT LATEX SOURCE ---
${i.latex}

INSTRUCTION: 
1. Your goal is to IMPROVE the reviewer score (Current: ${i.score}).
2. Address the 'Weaknesses' and 'Questions' in the Reviewer Feedback above.
3. Output the JSON Worklog first, then the Full Revised LaTeX.
`
}

/** Not in upstream (which just skips a failed round): asks the writer to repair compile errors. */
export function fixCompileErrorsPrompt(latex: string, errors: string[], logTail: string): string {
  return `You are a LaTeX expert. The LaTeX document below failed to compile. Fix ONLY what is needed to make it compile.
CRITICAL: Do NOT change any content, text, claims, data, or citations unless that is strictly required to fix the error. Do not add new packages unless absolutely necessary. Do not remove the \\documentclass or essential preamble.

--- COMPILE ERRORS ---
${errors.slice(0, 20).join('\n')}

--- END OF COMPILE LOG ---
${logTail}

--- CURRENT LATEX SOURCE ---
${latex}

Output the Full Revised LaTeX only, inside a
\`\`\`latex
paper_content
\`\`\`
block.
`
}
