# IJCAI 2027 paper-writing guidelines

## Format and template
* Use the official `ijcai27.sty` and `named.bst` from the IJCAI-27 formatting kit (included, unmodified). Preamble: `\documentclass{article}`, letter page size, `\usepackage{ijcai27}` plus the kit's packages (`times`, `url`, `hyperref[hidelinks]`, `caption[small]`, `lineno[switch]`, ...). Keep `\linenumbers` in the review version; remove it only for the camera-ready.
* Bibliography: `\bibliographystyle{named}` and `\bibliography{references}`. Do not change margins, fonts or spacing.
* Appendix sections must use letters (`\appendix`).

## Length
* **9 pages total: 7 pages of body including figures and tables, plus up to 2 pages for references.** The ethical statement and the Use of AI statement may sit on the reference pages. Over-length papers are rejected without review.

## Abstract
* One paragraph. No word limit confirmed (not confirmed - check the official page).

## Review and anonymity
* Double-blind. The author block stays anonymous. No acknowledgements or contribution statement in the submission. The Use of AI section IS included in the submission but must not reveal identity. Cite your own prior work in the third person.

## Required sections and statements
* **Use of AI (required if AI tools were used beyond polishing the text)**: dedicated unnumbered `\section*{Use of AI}` after all regular sections and before the references. Name the tools, what they were used for, and how the results were checked; label AI-produced parts where they appear. It does not count as content.
* **Ethical Statement**: optional, unnumbered, `\section*{Ethical Statement}`, may go on the reference pages.

## Figures, tables and supplementary material
* Figures in `figures/`; legible in grayscale. Supplementary material up to 50 MB (PDF or ZIP), anonymized; an appendix is included by the full-paper deadline.

## References
* `named.bst` style (author-year in text). Complete BibTeX entries.

## Key dates (as of 2026-12-19)
* Abstract Jan 4, 2027; full paper Jan 11, 2027; notification Apr 21; camera-ready May 7; conference in Kyoto, Aug 7-13, 2027 (AoE). USD 100 fee unless a primary-paper initiative applies.

## Sources
* https://2027.ijcai.org/ijcai-2027-call-for-papers-main-track/
* https://www.ijcai.org/authors_kit
* Official kit: https://www.ijcai.org/sites/default/files/Guidelines/FormattingGuidelines-IJCAI-27.zip
