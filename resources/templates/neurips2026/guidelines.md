# NeurIPS 2026 paper-writing guidelines

## Format and template
* Use the official style file `neurips_2026.sty` (included, unmodified). Document class: `\documentclass{article}` with `\usepackage{neurips_2026}`. Never edit the style file; tweaking it can be grounds for desk rejection.
* For the review submission use the default option (Main Track, double-blind). Do NOT add `final` or `preprint`: omitting them anonymizes the paper and adds line numbers (do not refer to line numbers in the text). Other track options exist (`position`, `eandd`, `creativeai`, workshop and `education` options); keep the default unless the user names another track.
* Citations are numbered/bracketed via natbib (`\citep`, `\citet`). The template uses `plainnat`; the official kit contains no .bst file.
* Keep the kit's package set (hyperref, url, booktabs, amsfonts, nicefrac, microtype, xcolor). Do not change fonts or margins.

## Length
* **Main paper: at most 9 pages of content, including figures and tables.** Papers over the limit are not reviewed. Camera-ready allows 1 extra page.
* References, acknowledgments, the paper checklist and technical appendices do NOT count towards the 9 pages. Appendices go after the references in the same PDF (no separate appendix PDF); the paper must stand alone without them.
* PDF size limit: 50 MB.

## Abstract
* One paragraph, no stated length limit (not confirmed - check the official page). Indented 1/2 inch on both margins, 10 pt. Keep it short and self-contained.

## Review and anonymity
* Double-blind. Do not include real author names, affiliations, or identifying acknowledgments. Use "Anonymous Author(s)". Refer to your own prior work in the third person.
* No acknowledgments at submission time (the Funding Transparency Statement and lay summary are camera-ready items, added only after acceptance).

## Required sections and statements
* **NeurIPS Paper Checklist is mandatory**: it is `\input{checklist.tex}` at the very end of the document, after the references and appendix. Do not remove it; papers without it are desk rejected. Answer every question with \answerYes{}, \answerNo{} or \answerNA{} plus a short justification, and keep the justification consistent with the paper text.
* Include a Limitations section (the checklist asks about it).
* Choose the contribution type (General, Theory, Use-Inspired, Concept and Feasibility, or Negative Results) as the submission form asks.
* If LLMs or agents were an important or non-standard part of the method, describe that use in the paper.

## Figures, tables and supplementary material
* Figures in `figures/`. Make them legible in grayscale and at print size; use booktabs tables.
* Code and data: submit as a single anonymized ZIP of up to 100 MB, separately from the PDF.

## References
* Numbered natbib style; keep the .bib complete. Cite with `\citep{key}` / `\citet{key}`.

## Key dates (as of 2026-12-19)
* NeurIPS 2026 (past): abstract May 4, full paper May 6, notification Sep 24, 2026 (AoE). NeurIPS 2027 has not been announced.

## Sources
* https://neurips.cc/Conferences/2026/CallForPapers
* https://neurips.cc/Conferences/2026/MainTrackHandbook
* Official kit: https://media.neurips.cc/Conferences/NeurIPS2026/Formatting_Instructions_For_NeurIPS_2026.zip
