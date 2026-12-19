# ACL 2027 (ACL Rolling Review) paper-writing guidelines

## Format and template
* Use the official `acl.sty` and `acl_natbib.bst` from the acl-org style files (included, unmodified; authors must not modify style files). Preamble: `\documentclass[11pt]{article}` and `\usepackage[review]{acl}` (anonymous review). Use `[final]` only for the camera-ready. Keep `times`, `latexsym`, `fontenc`, `inputenc`, `microtype`, `inconsolata` as in the kit.
* Use two columns and author-year citations with `\citep` or `\citet`. Write only `\bibliography{references}` for the bibliography. The `acl.sty` package already selects `acl_natbib`, so adding another `\bibliographystyle` command causes a BibTeX error. Include DOI or URL fields in BibTeX where possible.
* Do not change margins, fonts or spacing. Use pdfLaTeX (LuaLaTeX/XeLaTeX only for non-Latin scripts).

## Length
* **Long paper: 8 pages of content. Short paper: 4 pages.** The Limitations section, the optional Ethical Considerations section and the references do not count and come after the conclusion. Appendices follow the references (no stated limit). If the user does not say long or short, assume long (8 pages).

## Abstract
* One paragraph; no word limit confirmed (not confirmed - check the official page).

## Review and anonymity
* Double-blind (two-way anonymized) through ARR. The author block stays "Anonymous ACL submission". Do not reveal identity in the text, acknowledgments, URLs or supplementary material; no Dropbox/Google Drive links. Preprints are allowed unless the authors choose the no-preprint commitment.

## Required sections and statements
* **Limitations (mandatory, unnumbered `\section*{Limitations}`)**: a missing Limitations section leads to desk rejection. Place it after the Conclusion and before the references. Be concrete and honest about scope, data and failure modes.
* **Responsible NLP checklist**: completed in the ARR/OpenReview submission form (not in the .tex); keep the paper consistent with the answers.
* Ethical Considerations: optional unnumbered section, after Limitations.
* Acknowledgments are omitted in the review version.

## Figures, tables and supplementary material
* Figures in `figures/`; legible in grayscale; use booktabs tables. Supplementary material must be anonymized.

## References
* Author-year, `acl_natbib.bst`. Prefer ACL Anthology BibTeX entries with DOIs/URLs.

## Key dates (as of 2026-12-19)
* ARR cycle deadline Jan 4, 2027 (also the final ARR date for ACL 2027); reviews due Feb 6; ACL 2027 commitment Mar 15, 2027; later cycles not listed. From Oct 2026 a reviewer-capacity submission cap applies.

## Sources
* https://aclrollingreview.org/cfp
* https://aclrollingreview.org/dates
* https://github.com/acl-org/acl-style-files
