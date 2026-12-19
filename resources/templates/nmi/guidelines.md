# Nature Machine Intelligence paper-writing guidelines

## Format and template
* No journal LaTeX template is needed. Formatting is required only at acceptance in principle; any standard class, single file, default fonts, no non-standard packages.
* Skeleton: `\documentclass[11pt]{article}`, single column, 1.5 line spacing (`setspace`), numbered references via natbib with the `naturemag` style. For the final accepted version Nature journals want a single `.tex` with the reference list embedded (no `.bib`); that is a later step, not needed now.
* Keep the skeleton's section markers intact and write only between them. The Introduction has no subheadings; Results may use topical subheadings; Discussion has none.

## Length
* **Article**: main text **<=3,500 words** excluding abstract, Methods, references and legends; **<=6 display items**; about 50 references.
* **Analysis**: 3,500 words, 6 items, abstract 100-150 words.

## Abstract
* **<=150 words**, unreferenced, a single paragraph that states the problem, the approach, the key result and the significance.

## Review and anonymity
* Single-anonymised by default; double-anonymised option available. No presubmission enquiries.

## Required sections and statements
* Order: Abstract, Introduction, Results, Discussion, Methods, then Data availability, Code availability, the statements below, References.
* Required statements: Data availability, Code availability, Competing interests, Author contributions, Funding statement, Acknowledgements.
* The journal requires code access; the exact policy was not retrieved — check the official page. A Reporting Summary is also expected (not confirmed).
* Document any use of AI/LLM tools in Methods.

## Figures, tables and supplementary material
* Same Nature rules as Nature Methods: 300 dpi minimum, maximum width 180 mm, 5-7 pt sans-serif labels.
* Cite figures in order; keep legends concise and free of methods detail.

## References
* Numbered in order of citation, Nature style. Cite with `\cite{key}`. The `naturemag` style approximates this; the journal's own style is applied at typesetting.

## Key dates (as of 2026-12-19)
* No dates in the research; submissions are continuous.

## Sources
* https://www.nature.com/natmachintell/content
* https://www.nature.com/natmachintell/submission-guidelines/aip-and-formatting
