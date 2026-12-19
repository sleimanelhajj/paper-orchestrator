# ICML 2027 paper-writing guidelines

## Format and template
* Use the official `icml2027.sty` and `icml2027.bst` (included, unmodified, with `algorithm.sty`, `algorithmic.sty`, `fancyhdr.sty`). Document class: `\documentclass{article}` with `\usepackage{icml2027}` (no option = anonymous submission; `[accepted]` only for the camera-ready).
* Two-column format. Title, authors and affiliations go in the `\twocolumn[ \icmltitle{...} ... ]` block; keep `\printAffiliationsAndNotice{}`.
* Bibliography: `\bibliography{references}` with `\bibliographystyle{icml2027}`. Protect capitalized words in titles with braces.
* Do not alter margins, fonts or spacing.

## Length
* **Main body: at most 8 pages at submission (9 pages for the camera-ready).** Over-limit papers are automatically rejected.
* References, the Impact Statement, the AI Disclosure Statement, acknowledgments and appendices are not counted and have no limit.

## Abstract
* A single paragraph, ideally 4-6 sentences (the kit's guidance). No hard limit confirmed.

## Review and anonymity
* Double-blind. Do not reveal authors or affiliations in the submission; the style hides them when `[accepted]` is not used. Cite your own prior work in the third person. Omit acknowledgments in the submission.
* A fee and a reciprocal reviewer designation apply at submission (done in OpenReview, not in the paper).

## Required sections and statements
* **AI Disclosure Statement** (required): unnumbered `\section*{AI Disclosure Statement}` before References; describe substantive use of generative AI in the research and writing (routine spelling/grammar help need not be disclosed). Short, a few sentences. Not counted in pages. LLMs cannot be authors.
* **Impact Statement**: the official call lists it as a camera-ready requirement for the main track, while the kit text says required; include it, unnumbered, before References. If there are no special consequences, the kit's standard sentence may be used verbatim.
* Place these (with Acknowledgments) before the bibliography; they do not count towards the page limit.

## Figures, tables and supplementary material
* Figures in `figures/`; ensure readability in grayscale. Use booktabs tables.
* Appendices may follow the references (no limit). A supplementary manuscript and code/data are allowed at submission, anonymized (code as a zip or an anonymous link in a text file). No supplement in the camera-ready.

## References
* Author-year natbib style from `icml2027.bst`; `\citep`/`\citet`.

## Key dates (as of 2026-12-19)
* OpenReview profiles Dec 31, 2026; abstract Jan 14, 2027; full paper Jan 22, 2027 (AoE); fee Jan 28; first-stage rejections Feb 23; decisions May 3; camera-ready May 28, 2027.

## Sources
* https://icml.cc/Conferences/2027/AuthorInstructions
* https://icml.cc/Conferences/2027/CallForPapers
* Official kit: https://media.icml.cc/Conferences/ICML2027/styles/icml2027.zip
