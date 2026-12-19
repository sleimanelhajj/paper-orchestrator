# ICLR 2027 paper-writing guidelines

## Format and template
* Use the official `iclr2027_conference.sty` and `iclr2027_conference.bst` (included, unmodified, with `natbib.sty`, `fancyhdr.sty`, `math_commands.tex`). Document class: `\documentclass{article}` with `\usepackage{iclr2027_conference,times}`.
* Do not add the `final` option for submission (it de-anonymizes). Do not change margins or fonts.
* Optional math macros via `\input{math_commands.tex}`.

## Length
* **Main text: at most 9 pages at submission** (over the limit is a desk reject; 10 pages for rebuttal/camera-ready).
* References are excluded; appendices are unlimited. The AI use statement does not count towards the page limit. The ethics statement is optional, at most 1 page.

## Abstract
* One paragraph, indented 1/2 inch on both margins, 10 pt. No word limit confirmed.

## Review and anonymity
* Double-blind via OpenReview. Do not include real author names, affiliations or acknowledgments in the submission. Cite your own prior work in the third person. Do not refer to an arXiv version.

## Required sections and statements
* **AI use statement (required)**: unnumbered section; say which tasks generative AI tools were used for, that the authors reviewed all AI-assisted work, and that they take responsibility for the content. At most 1 page; not counted in the page limit.
* Reproducibility statement: recommended (one paragraph pointing to code, data, proofs).
* Ethics statement: optional, at most 1 page.

## Figures, tables and supplementary material
* Figures in `figures/`; keep legible at print size. Supplementary material has the same deadline as the paper, preferably one PDF with the supplement after the references; anonymized zipped code or an anonymous repository is allowed.

## References
* Author-year natbib (`\citep`, `\citet`) with `iclr2027_conference.bst`.

## Key dates (as of 2026-12-19)
* ICLR 2027 (past): abstract Sep 18, 2026; paper Sep 25, 2026 (AoE) per the call (the author-guidelines snippet showed conflicting Sep 11/16 - not confirmed); decisions Dec 16, 2026. ICLR 2028 not announced.

## Sources
* https://iclr.cc/Conferences/2027/CallForPapers
* https://iclr.cc/Conferences/2027/AuthorGuidelines
* Official kit: https://media.iclr.cc/Conferences/ICLR2027/iclr-2027-style-files.zip
