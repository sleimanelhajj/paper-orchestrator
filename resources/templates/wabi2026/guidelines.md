# WABI 2026 paper-writing guidelines

## Format and template
- Use the LIPIcs class `lipics-v2021` (`\documentclass[a4paper,USenglish,cleveref,autoref,thm-restate]{lipics-v2021}`). Do not change fonts or spacing; do not load `times`, `enumitem` or `paralist`.
- Keep the bibliography style `plainurl` (numbered; do not use author-year).
- Fill in the mandatory metadata macros: `\title`, one `\author` per author, `\authorrunning`, `\Copyright`, `\ccsdesc`, `\keywords`.
- The first lines of `template.tex` hold a shim for the tectonic compiler (fontawesome5 stub); leave it in place.

## Length
- Maximum 15 pages, excluding the front page (authors, affiliations, keywords, abstract), the references, and a brief appendix of up to 5 pages. Check the compiled page count against this.

## Abstract
- Write a short abstract. In addition the submission needs a plain-language summary (problem, motivation, results, significance) for non-specialists, entered at submission.

## Review and anonymity
- Review type is not confirmed — check the official page. The template is non-anonymous; if the call asks for anonymised submission, add the class option `anonymous`.

## Required sections and statements
- Sections used: Introduction, Preliminaries, Methods, Results, Discussion, Conclusion (conventional order; not a confirmed requirement).
- Plain-language summary for non-specialists (at submission).
- Notify the chairs if the paper is submitted simultaneously to a journal.

## Figures, tables and supplementary material
- Figure requirements are not confirmed. LIPIcs suggests graphics of at least 300 dpi, preferably PDF; put files in `figures/`.
- A brief appendix of up to 5 pages is outside the page limit (use `\appendix`).

## References
- BibTeX with `plainurl`; avoid BibTeX warnings.

## Key dates (as of 2026-12-19)
- 2026: abstract 14 May, full paper 21 May, notification 25 Jun, camera-ready 2 Jul, conference 31 Aug-2 Sep 2026 (L'Aquila). 2027 dates are not announced.

## Sources
- https://algo-conference.org/2026/wabi/
- https://drops.dagstuhl.de/entities/volume/LIPIcs-volume-390
- https://drops.dagstuhl.de/styles/lipics-v2021/
