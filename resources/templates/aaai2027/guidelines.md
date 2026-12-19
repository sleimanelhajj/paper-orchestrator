# AAAI-27 paper-writing guidelines

## Format and template
* Use the official AAAI Author Kit style `aaai2027.sty` and `aaai2027.bst` (included, unmodified; **modifying them is forbidden**). Preamble: `\documentclass[letterpaper]{article}` and `\usepackage[submission]{aaai2027}`. Keep every line marked "DO NOT CHANGE THIS" exactly as in the template. `natbib` and `caption` must be loaded without options.
* The `aaai2027.sty` sets the bibliography style itself: do NOT write `\bibliographystyle`. Just `\bibliography{references}`.
* **Forbidden packages**: `hyperref`, `navigator`, `geometry`, `authblk`, and anything that changes margins, fonts, spacing or `\columnsep`. Never use `\input` to split the source: the whole paper must be one .tex file (only the .bib is separate).
* Sections are unnumbered by default (`secnumdepth` 0); only change that if numbering is wanted.
* No `\vspace` hacks to squeeze text.

## Length
* **Up to 9 pages in total: 7 content pages plus 2 pages reserved for references only.** Extra pages cost 300 USD at camera-ready. An ethics statement, if any, must fit within the 7 pages. Acknowledgments are omitted in the submission.

## Abstract
* One paragraph. No word limit confirmed (not confirmed - check the official page).

## Review and anonymity
* Double-blind (two-phase review). Write "Anonymous Submission" as the sole author and leave affiliations empty (the `submission` option also removes the copyright footer). Clear the PDF metadata before submitting. Anonymize references to your own prior work.

## Required sections and statements
* The **Reproducibility Checklist** is uploaded separately at submission (the kit provides `ReproducibilityChecklist.tex/.pdf`; it is not `\input` into the paper, so it is not part of this template). Answer it truthfully and make the paper consistent with the answers.
* Confirm the paper is not under review elsewhere (submission form).

## Figures, tables and supplementary material
* Figures in `figures/`; use `graphicx` as loaded. Legible in grayscale. Pseudocode with `algorithm` + `algorithmic` is supported.
* For the 2026 cycle a supplementary document and code were due Jul 31; proofs and pseudocode may go there; code is expected at submission.

## References
* Author-year natbib via `aaai2027.bst`. Complete BibTeX entries: missing fields are unacceptable. Use the right entry types.

## Key dates (as of 2026-12-19)
* AAAI-27 (call closed): abstract Jul 21, full paper Jul 28, supplementary Jul 31, 2026; camera-ready Dec 14, 2026; conference Feb 2027, Montreal. AAAI-28 not yet announced.

## Sources
* https://aaai.org/conference/aaai/aaai-27/submission-instructions/
* https://aaai.org/authorkit27/
* Official kit: https://aaai.org/wp-content/uploads/2026/10/AuthorKit27.zip

## Building this template

AAAI's official `aaai2027.sty` requires pdfLaTeX (`\RequirePDFTeX`) and must not be modified. Paper Orchestrator's built-in engine (tectonic) is XeTeX-based, so this venue only builds when pdfLaTeX is installed (MiKTeX or TeX Live). The app checks this before a run starts. Do not load `hyperref`, `geometry`, `setspace`, `titlesec` or the other packages the style forbids.
