# Journal of Biomedical Informatics paper-writing guidelines

## Format and template
* Use Elsevier's `elsarticle` class: `\documentclass[preprint,12pt]{elsarticle}` (single-column review layout; `review` is also possible) with `\bibliographystyle{elsarticle-num}` (numbered). The class and numbered style are confirmed by Elsevier's general LaTeX page; journal-specific rules were NOT retrieved (ScienceDirect blocked access), so whether this journal prefers numbered or author-year (`elsarticle-harv`) is not confirmed — check the official page.
* Keep the skeleton's section markers intact and write only between them.

## Length
* Page/word limit: not confirmed — check the official page. Keep the paper concise and as short as the content allows.

## Abstract
* Abstract length: not confirmed — check the official page. Elsevier abstracts are typically a single paragraph of at most about 250 words (typical, unverified). Add 4-6 keywords separated with `\sep`.
* Elsevier journals commonly also require 3-5 Highlights (typical, unverified); uncomment the `highlights` block if the user confirms.

## Review and anonymity
* Review type not confirmed (Elsevier journals are single- or double-anonymized per journal). Do not anonymize unless the user says so.

## Required sections and statements
* Typical Elsevier layout (not confirmed for this journal): Abstract, Keywords, Introduction, Methods, Results, Discussion, Conclusion.
* Typical Elsevier statements, included as unnumbered sections in the skeleton (not confirmed for this journal): CRediT authorship contribution statement, Declaration of competing interest, Funding, Data availability, Declaration of generative AI use, Acknowledgements.

## Figures, tables and supplementary material
* Figure requirements not confirmed. Put figures in `figures/`, caption below figures and above tables, refer to every figure and table in the text.

## References
* Numbered (`elsarticle-num`). Cite with `\cite{key}`. Include DOIs where known.

## Key dates (as of 2026-12-19)
* No dates in the research; journal submissions are continuous.

## Sources
* https://www.elsevier.com/researcher/author/policies-and-guidelines/latex-instructions
* https://ctan.org/pkg/elsarticle
