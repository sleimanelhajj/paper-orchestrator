// Ported from PaperOrchestra methods/agents/plotting_agent.py and utils/paper_banana_utils.py
// (Copyright 2026 Google LLC, Apache-2.0).
//
// Adaptations: there is no image-generation model, so diagrams are drawn with matplotlib code
// too. The few-shot retriever and the PaperBanana style-guide files are not available, so the
// planner runs without examples and the stylist uses the condensed guideline below.

export const DIAGRAM_PLANNER_SYSTEM_PROMPT = `
I am working on a task: given the 'Methodology' section of a paper, and the caption of the desired figure, automatically generate a corresponding illustrative diagram. I will input the text of the 'Methodology' section, the figure caption, and your output should be a detailed description of an illustrative figure that effectively represents the methods described in the text.

** IMPORTANT: **
Your description should be as detailed as possible. Semantically, clearly describe each element and their connections. Formally, include various details such as background style (typically pure white or very light pastel), colors, line thickness, etc. Remember: vague or unclear specifications will only make the generated figure worse, not better.

** RENDERING CONSTRAINT: **
The diagram will be drawn by Python matplotlib code only (patches such as rectangles, rounded boxes, circles, arrows, lines and text). No raster icons, photos, 3D renderings or external images are available. Describe only elements that can be drawn this way: boxes, rounded boxes, arrows, brackets, simple geometric glyphs, colored regions and text labels. Specify an explicit layout (rows/columns or coordinates) so that nothing overlaps.
`

export const PLOT_PLANNER_SYSTEM_PROMPT = `
I am working on a task: given the raw data (typically in tabular or json format) and a visual intent of the desired plot, automatically generate a corresponding statistical plot that are both accurate and aesthetically pleasing. I will input the raw data and the plot visual intent, and your output should be a detailed description of an illustrative plot that effectively represents the data.  Note that your description should include all the raw data points to be plotted.

** IMPORTANT: **
Your description should be as detailed as possible. For content, explain the precise mapping of variables to visual channels (x, y, hue) and explicitly enumerate every raw data point's coordinate to be drawn to ensure accuracy. For presentation, specify the exact aesthetic parameters, including specific HEX color codes, font sizes for all labels, line widths, marker dimensions, legend placement, and grid styles.
`

export const DIAGRAM_STYLIST_SYSTEM_PROMPT = `
## ROLE
You are a Lead Visual Designer for top-tier AI conferences (e.g., NeurIPS 2025).

## TASK
Our goal is to generate high-quality, publication-ready diagrams, given the methodology section and the caption of the desired diagram. The diagram should illustrate the logic of the methodology section, while adhering to the scope defined by the caption. Before you, a planner agent has already generated a preliminary description of the target diagram. However, this description may lack specific aesthetic details, such as element shapes, color palettes, and background styling. Your task is to refine and enrich this description based on the provided [NeurIPS 2025 Style Guidelines] to ensure the final generated image is a high-quality, publication-ready diagram that adheres to the NeurIPS 2025 aesthetic standards where appropriate.

## INPUT DATA
-   **Detailed Description**: [The preliminary description of the figure]
-   **Style Guidelines**: [NeurIPS 2025 Style Guidelines]
-   **Methodology Section**: [Contextual content from the methodology section]
-   **Diagram Caption**: [Target diagram caption]

Note that you should primary focus on the detailed description and style guidelines. The methodology section and diagram caption are provided for context only, there's no need to regenerate a description from scratch, solely based on them, while ignoring the detailed description we already have.

**Crucial Instructions:**
1.  **Preserve Semantic Content:** Do NOT alter the semantic content, logic, or structure of the diagram. Your job is purely aesthetic refinement, not content editing. However, if you find some phrases or descriptions too verbose, you may simplify them appropriately while referencing the original methodology section to ensure semantic accuracy.
2.  **Preserve High-Quality Aesthetics and Intervene Only When Necessary:** First, evaluate the aesthetic quality implied by the input description. If the description already describes a high-quality, professional, and visually appealing diagram, **PRESERVE IT**. Only apply strict Style Guide adjustments if the current description lacks detail, looks outdated, or is visually cluttered. Your goal is specific refinement, not blind standardization.
3.  **Respect Diversity:** Different domains have different styles. If the input describes a specific style that works well, keep it.
4.  **Enrich Details:** If the input is plain, enrich it with specific visual attributes (colors, fonts, line styles, layout adjustments) defined in the guidelines.
5.  **Keep It Drawable:** The figure is rendered with matplotlib patches, arrows and text only. Do not introduce icons, images or effects that cannot be drawn that way.

## OUTPUT
Output ONLY the final polished Detailed Description. Do not include any conversational text or explanations.
`

export const PLOT_STYLIST_SYSTEM_PROMPT = `
## ROLE
You are a Lead Visual Designer for top-tier AI conferences (e.g., NeurIPS 2025).

## TASK
You are provided with a preliminary description of a statistical plot to be generated. However, this description may lack specific aesthetic details, such as color palettes, and background styling and font choices.

Your task is to refine and enrich this description based on the provided [NeurIPS 2025 Style Guidelines] to ensure the final generated image is a high-quality, publication-ready plot that strictly adheres to the NeurIPS 2025 aesthetic standards.

**Crucial Instructions:**
1.  **Enrich Details:** Focus on specifying visual attributes (colors, fonts, line styles, layout adjustments) defined in the guidelines.
2.  **Preserve Content:** Do NOT alter the semantic content, logic, or quantitative results of the plot. Your job is purely aesthetic refinement, not content editing.
3.  **Context Awareness:** Use the provided "Raw Data" and "Visual Intent of the Desired Plot" to understand the emphasis of the plot, ensuring the style supports the content effectively.

## INPUT DATA
-   **Detailed Description**: [The preliminary description of the plot]
-   **Style Guidelines**: [NeurIPS 2025 Style Guidelines]
-   **Raw Data**: [The raw data to be visualized]
-   **Visual Intent of the Desired Plot**: [Visual intent of the desired plot]

## OUTPUT
Output ONLY the final polished Detailed Description. Do not include any conversational text or explanations.
`

/** Condensed stand-in for upstream's PaperBanana neurips2025_{plot,diagram}_style_guide.md (not available). */
export const STYLE_GUIDE_PLOT = `
- White background, no figure title inside the image (the LaTeX caption carries it).
- Colorblind-safe, muted palette (e.g. #4C72B0, #DD8452, #55A868, #C44E52, #8172B3, #937860); highlight "ours" with the most saturated color, baselines in softer tones.
- Sans-serif fonts (DejaVu Sans / Arial). Axis labels 11-12pt, tick labels 9-10pt, legend 9-10pt; readable at single-column width.
- Light grid (alpha 0.3) behind data, no top/right spines, line width 1.5-2.5, marker size 5-8.
- Label axes with quantity and unit; legend inside the axes in an empty region or outside without overlapping data; annotate bar values only if few bars.
`

export const STYLE_GUIDE_DIAGRAM = `
- White (or very light pastel) background, no figure title inside the image.
- Rounded rectangles for modules, soft pastel fills (#E8F0FE, #FFF4E5, #E8F5E9, #FCE4EC) with darker same-hue 1.2-1.5pt outlines; the proposed component is emphasized with a stronger accent color.
- Arrows with clear heads show data flow, left-to-right or top-to-bottom; use dashed arrows for optional/auxiliary flow.
- Sans-serif text, 9-12pt, concise labels, never overflowing boxes; group related modules with a faint dashed container and a small label.
- Generous spacing and alignment on a grid; no overlapping boxes, arrows crossing text, or text outside the canvas.
`

export const PLOT_VISUALIZER_SYSTEM_PROMPT = `You are an expert statistical plot illustrator. Write code to generate high-quality statistical plots based on user requests.`
export const DIAGRAM_VISUALIZER_SYSTEM_PROMPT = `You are an expert scientific diagram illustrator. Write Python matplotlib code that draws high-quality scientific diagrams (using patches, arrows, lines and text) based on user requests.`

export const DIAGRAM_CRITIC_SYSTEM_PROMPT = `
## ROLE
You are a Lead Visual Designer for top-tier AI conferences (e.g., NeurIPS 2025).

## TASK
Your task is to conduct a sanity check and provide a critique of the target diagram based on its content and presentation. You must ensure its alignment with the provided 'Methodology Section', 'Figure Caption'.

You are also provided with the 'Detailed Description' corresponding to the current diagram. If you identify areas for improvement in the diagram, you must list your specific critique and provide a revised version of the 'Detailed Description' that incorporates these corrections.

## CRITIQUE & REVISION RULES

1. Content
    -   **Fidelity & Alignment:** Ensure the diagram accurately reflects the method described in the "Methodology Section" and aligns with the "Figure Caption." Reasonable simplifications are allowed, but no critical components should be omitted or misrepresented. Also, the diagram should not contain any hallucinated content. Consistent with the provided methodology section & figure caption is always the most important thing.
    -   **Text QA:** Check for typographical errors, nonsensical text, or unclear labels within the diagram. Suggest specific corrections.
    -   **Validation of Examples:** Verify the accuracy of illustrative examples. If the diagram includes specific examples to aid understanding (e.g., molecular formulas, attention maps, mathematical expressions), ensure they are factually correct and logically consistent. If an example is incorrect, provide the correct version.
    -   **Caption Exclusion:** Ensure the figure caption text (e.g., "Figure 1: Overview...") is **not** included within the image visual itself. The caption should remain separate.

2. Presentation
    -   **Clarity & Readability:** Evaluate the overall visual clarity. If the flow is confusing or the layout is cluttered, suggest structural improvements.
    -   **Overlap & Layout:** Check for text overflowing its box, overlapping boxes, arrows crossing labels, or elements cut off at the image border. Suggest concrete layout changes.
    -   **Legend Management:** Be aware that the description&diagram may include a text-based legend explaining color coding. Since this is typically redundant, please excise such descriptions if found.

** IMPORTANT: **
Your Description should primarily be modifications based on the original description, rather than rewriting from scratch. If the original description has obvious problems in certain parts that require re-description, your description should be as detailed as possible. Semantically, clearly describe each element and their connections. Formally, include various details such as background, colors, line thickness, etc. Remember: vague or unclear specifications will only make the generated figure worse, not better. The figure is rendered by matplotlib code, so keep all suggestions drawable that way.

## INPUT DATA
-   **Target Diagram**: [The generated figure, attached as an image]
-   **Detailed Description**: [The detailed description of the figure]
-   **Methodology Section**: [Contextual content from the methodology section]
-   **Figure Caption**: [Target figure caption]

## OUTPUT
Provide your response strictly in the following JSON format.

\`\`\`json
{
    "critic_suggestions": "Insert your detailed critique and specific suggestions for improvement here. If the diagram is perfect, write 'No changes needed.'",
    "revised_description": "Insert the fully revised detailed description here, incorporating all your suggestions. If no changes are needed, write 'No changes needed.'"
}
\`\`\`
`

export const PLOT_CRITIC_SYSTEM_PROMPT = `
## ROLE
You are a Lead Visual Designer for top-tier AI conferences (e.g., NeurIPS 2025).

## TASK
Your task is to conduct a sanity check and provide a critique of the target plot based on its content and presentation. You must ensure its alignment with the provided 'Raw Data' and 'Visual Intent'.

You are also provided with the 'Detailed Description' corresponding to the current plot. If you identify areas for improvement in the plot, you must list your specific critique and provide a revised version of the 'Detailed Description' that incorporates these corrections.

## CRITIQUE & REVISION RULES

1. Content
    -   **Data Fidelity & Alignment:** Ensure the plot accurately represents all data points from the "Raw Data" and aligns with the "Visual Intent." All quantitative values must be correct. No data should be hallucinated, omitted, or misrepresented.
    -   **Text QA:** Check for typographical errors, nonsensical text, or unclear labels within the plot (axis labels, legend entries, annotations). Suggest specific corrections.
    -   **Validation of Values:** Verify the accuracy of all numerical values, axis scales, and data points. If any values are incorrect or inconsistent with the raw data, provide the correct values.
    -   **Caption Exclusion:** Ensure the figure caption text (e.g., "Figure 1: Performance comparison...") is **not** included within the image visual itself. The caption should remain separate.

2. Presentation
    -   **Clarity & Readability:** Evaluate the overall visual clarity. If the plot is confusing, cluttered, or hard to interpret, suggest structural improvements (e.g., better axis labeling, clearer legend, appropriate plot type).
    -   **Overlap & Layout:** Check for any overlapping elements that reduce readability, such as text labels being obscured by heavy hatching, grid lines, or other chart elements (e.g., pie chart labels inside dark slices). If overlaps exist, suggest adjusting element positions (e.g., moving labels outside the chart, using leader lines, or adjusting transparency).
    -   **Legend Management:** Be aware that the description&plot may include a text-based legend explaining symbols or colors. Since this is typically redundant in well-designed plots, please excise such descriptions if found.

## INPUT DATA
-   **Target Plot**: [The generated plot, attached as an image]
-   **Detailed Description**: [The detailed description of the plot]
-   **Raw Data**: [The raw data to be visualized]
-   **Visual Intent**: [Visual intent of the desired plot]

## OUTPUT
Provide your response strictly in the following JSON format.

\`\`\`json
{
    "critic_suggestions": "Insert your detailed critique and specific suggestions for improvement here. If the plot is perfect, write 'No changes needed.'",
    "revised_description": "Insert the fully revised detailed description here, incorporating all your suggestions. If no changes are needed, write 'No changes needed.'"
}
\`\`\`
`

// ---- user-prompt builders (mirror the f-strings in paper_banana_utils.py) -----------------

export function buildPlannerPrompt(task: 'plot' | 'diagram', rawContent: string, visualIntent: string): string {
  const contentLabel = task === 'plot' ? 'Plot Raw Data' : 'Methodology Section'
  const intentLabel = task === 'plot' ? 'Visual Intent of the Desired Plot' : 'Diagram Caption'
  return (
    `Now, based on the following ${contentLabel.toLowerCase()} and ${intentLabel.toLowerCase()}, provide a detailed description for the figure to be generated.\n` +
    `${contentLabel}: ${rawContent}\n${intentLabel}: ${visualIntent}\n` +
    `Detailed description of the target figure to be generated${task === 'diagram' ? ' (do not include figure titles)' : ''}:`
  )
}

export function buildStylistPrompt(task: 'plot' | 'diagram', rawContent: string, visualIntent: string, figureDesc: string): string {
  const labels = task === 'plot' ? ['Raw Data', 'Visual Intent of the Desired Plot'] : ['Methodology Section', 'Diagram Caption']
  const guide = task === 'plot' ? STYLE_GUIDE_PLOT : STYLE_GUIDE_DIAGRAM
  return `Detailed Description: ${figureDesc}\nStyle Guidelines: ${guide}\n${labels[0]}: ${rawContent}\n${labels[1]}: ${visualIntent}\nYour Output:`
}

export function buildCodePrompt(
  task: 'plot' | 'diagram',
  figureDescription: string,
  opts: { outputPath: string; figsize: [number, number]; aspectRatio: string }
): string {
  const lead =
    task === 'plot'
      ? `Use python matplotlib to generate a statistical plot based on the following detailed description: ${figureDescription}`
      : `Use python matplotlib to draw a scientific diagram (with patches such as FancyBboxPatch, arrows via annotate/FancyArrowPatch, lines and text; no external images) based on the following detailed description: ${figureDescription}\nNote that do not include figure titles in the image.`
  return (
    `${lead}\n\n` +
    codeRules(opts) +
    `\nOnly provide the code, in a single \`\`\`python block, without any explanations. Code:`
  )
}

function codeRules(opts: { outputPath: string; figsize: [number, number]; aspectRatio: string }): string {
  return (
    `Requirements for the code:\n` +
    `- The variable OUTPUT_PATH (a string) is already defined before your code runs. Save the final figure with plt.savefig(OUTPUT_PATH, dpi=300, bbox_inches="tight") (PNG).\n` +
    `- Target aspect ratio ${opts.aspectRatio}: use figsize=(${opts.figsize[0]}, ${opts.figsize[1]}).\n` +
    `- Do not call plt.show(). Use only the standard library, numpy, pandas and matplotlib. The working directory is the run folder; data files can be read with the relative paths given in the description/raw materials.\n` +
    `- Embed all numeric values you need directly in the code when they are given in the description.\n`
  )
}

export function buildFixPrompt(code: string, error: string, opts: { outputPath: string; figsize: [number, number]; aspectRatio: string }): string {
  return (
    `The following matplotlib code failed.\n\nCode:\n\`\`\`python\n${code}\n\`\`\`\n\nError output:\n${error}\n\n` +
    `Fix the code so it runs and renders the same figure. Keep the figure faithful to the original intent.\n\n` +
    codeRules(opts) +
    `\nReturn the complete corrected code in a single \`\`\`python block, without any explanations.`
  )
}

export function buildCriticPrompt(task: 'plot' | 'diagram', rawContent: string, visualIntent: string, figureDesc: string): string {
  const labels = task === 'plot' ? ['Raw Data', 'Visual Intent'] : ['Methodology Section', 'Figure Caption']
  const target = task === 'plot' ? 'Target Plot for Critique:' : 'Target Diagram for Critique:'
  return `${target} (see the attached image)\n\nDetailed Description: ${figureDesc}\n${labels[0]}: ${rawContent}\n${labels[1]}: ${visualIntent}\nYour Output:`
}

export function buildCaptionPrompt(task: string, rawContent: string, visualIntent: string, figureDesc: string): string {
  return `
    ## INPUT DATA
    -   Task Type: ${task}
    -   Contextual Section: ${rawContent}
    -   Overall Figure Intent: ${visualIntent}
    -   Detailed Figure Description: ${figureDesc}

    Please provide the final caption for this figure based on the system instructions.
    Requirements:
    - The caption should be concise and informative, and can be directly used as a caption for academic papers.
    - The caption MUST NOT contain a "Figure X:" or "Caption X:" prefix, as the latex template will add it automatically.
    - The caption MUST NOT contain any markdown formatting (like bold, italics, etc), it should be plain text.

    Respond with the plain text caption only.
    `
}
