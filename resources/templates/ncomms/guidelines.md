# Nature Communications paper-writing guidelines

## Format and template
* No journal LaTeX template is needed. First submission is explicitly format-free (one file, up to 30 MB, figures inline or at the end). At revision LaTeX needs a standard class, single file, embedded numerical references.
* Skeleton: `\documentclass[11pt]{article}`, single column, 1.5 line spacing (`setspace`), numbered references via natbib with the `naturemag` style. For the final accepted version Nature journals want a single `.tex` with the reference list embedded (no `.bib`); that is a later step, not needed now.
* Keep the skeleton's section markers intact and write only between them. The Introduction has no subheadings; Results may use topical subheadings; Discussion has none.

## Length
* Main text ideally **<=5,000 words** excluding abstract, Methods, references and legends. Title <=15 words. Figure legends <=350 words.
* About 70 references; up to 10 display items (<=4 if the text is under 2,000 words). Methods are typically under 3,000 words.

## Abstract
* **<=200 words**, unreferenced, a single paragraph that states the problem, the approach, the key result and the significance.

## Review and anonymity
* Single-anonymised by default; double-anonymised is optional (tick the box and anonymise the manuscript yourself).

## Required sections and statements
* Order: Abstract, Introduction, Results, Discussion, Methods, then Data availability, Code availability, the statements below, References.
* Required statements: Data availability, Code availability, Competing interests, Author contributions, Funding statement, Acknowledgements.
* Competing interests are required for all papers. Code must be available to editors and reviewers at submission. Cite all authors unless there are 6 or more (then first author et al.).
* Document any use of AI/LLM tools in Methods.

## Figures, tables and supplementary material
* One- or two-column (88 / 180 mm); vector line art; TIFF at least 300 dpi for images; colour-blind-friendly palettes; legends <=350 words.
* Cite figures in order; keep legends concise and free of methods detail.

## References
* Numbered in order of citation, Nature style. Cite with `\cite{key}`. The `naturemag` style approximates this; the journal's own style is applied at typesetting.

## Key dates (as of 2026-12-19)
* No dates in the research; submissions are continuous.

## Sources
* https://www.nature.com/ncomms/submit/article
* https://www.nature.com/ncomms/submit/how-to-submit
