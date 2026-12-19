# Nature Methods paper-writing guidelines

## Format and template
* No journal LaTeX template is needed. Formatting is required only at acceptance; any standard class (article, revtex, amsart), single file, default Computer Modern fonts, no non-standard packages.
* Skeleton: `\documentclass[11pt]{article}`, single column, 1.5 line spacing (`setspace`), numbered references via natbib with the `naturemag` style. For the final accepted version Nature journals want a single `.tex` with the reference list embedded (no `.bib`); that is a later step, not needed now.
* Keep the skeleton's section markers intact and write only between them. The Introduction has no subheadings; Results may use topical subheadings; Discussion has none.

## Length
* **Article**: main text about **3,000 words** (up to 5,000 with editorial discretion), excluding abstract, Methods, references and legends; up to 6 figures/tables; about 50 references.
* **Brief Communication**: 1,200 words including abstract, references and legends (1,600 max); 2 display items (3 max); about 20 references; abstract <=70 words.
* Target the Article type unless the user says otherwise.

## Abstract
* **<=150 words**, unreferenced, a single paragraph that states the problem, the approach, the key result and the significance.

## Review and anonymity
* Single-anonymised by default; a double-anonymised option exists (author details then go in the cover letter).

## Required sections and statements
* Order: Abstract, Introduction, Results, Discussion, Methods, then Data availability, Code availability, the statements below, References.
* Required statements: Data availability, Code availability, Competing interests, Author contributions, Funding statement, Acknowledgements.
* A Nature Portfolio Reporting Summary is expected — exact requirement not confirmed; check the official page.
* Document any use of AI/LLM tools in Methods.

## Figures, tables and supplementary material
* 300 dpi minimum, maximum width 180 mm, 5-7 pt sans-serif labels; Extended Data max 10 items; source data encouraged.
* Cite figures in order; keep legends concise and free of methods detail.

## References
* Numbered in order of citation, Nature style. Cite with `\cite{key}`. The `naturemag` style approximates this; the journal's own style is applied at typesetting.

## Key dates (as of 2026-12-19)
* No dates in the research; submissions are continuous.

## Sources
* https://www.nature.com/nmeth/submission-guidelines/aip-and-formatting
* https://www.nature.com/nmeth/content
