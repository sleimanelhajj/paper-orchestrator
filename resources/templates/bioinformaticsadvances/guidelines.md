# Bioinformatics Advances (OUP) paper-writing guidelines

Instructions for writing a LaTeX paper for *Bioinformatics Advances* (Oxford University Press, open access).

## Format and template
* **Document class:** `\documentclass[...]{oup-authoring-template}` (OUP generic authoring class, fetched by the LaTeX engine; do not copy class files). Layout options: `contemporary`, `modern` or `traditional`, combined with `large`, `medium`, `mediumone` or `small`; `namedate` switches to author-year citations (default is numbered); `unnumsec` gives unnumbered headings. Keep the option `contemporary,large` unless told otherwise. Do not use `webpdf` (it crops the page and disturbs page counting).
* **Front matter macros:** `\journaltitle`, `\title`, `\author[affil,$\ast$]{...}`, `\address[n]{\orgdiv{}\orgname{}\orgaddress{\street{}\postcode{}\state{}\country{}}}`, `\corresp`, `\abstract{...}`, `\keywords{...}`, then `\maketitle`. Do not use `\city` (undefined in this class).
* **Bibliography:** the official `oup-plain.bst` / `oup-abbrvnat.bst` are not available to the compiler here, so the template uses the standard natbib styles `abbrvnat (author-year, via `namedate`; reference style itself is unconfirmed)` (compatible with the class's natbib). Use `\citep{}` / `\citet{}`. Keep the references in `references.bib`.
* A journal-specific layout option is not confirmed.

## Length
* **Original Article: 8 pages, at most 6 figures plus 6 tables, at most 50 references.**
* Application Note: 4 pages, 3 figures/tables, 15 references. Scientific Data: 4 pages, 10 references. Discovery Notes: 6 pages, 10 references.
* Check the compiled page count against the limit.

## Abstract
* **200 words maximum** (100 for Opinion); **5 keywords**. Structure beyond that is not confirmed.

## Review and anonymity
* Single-anonymised: author names are visible; do not anonymize.

## Required sections and statements
* Original Article: Abstract, Introduction, Methods (Algorithm and Implementation optional), Discussion, References. Results section: not confirmed as required; the template includes it.
* Discovery Notes: Abstract, Introduction, Methods, Results, Conclusion.
* **Data availability statement.**
* AI-use disclosure (cover letter plus Methods or Acknowledgements).
* Conflict of interest; declare editor/board involvement; ORCID; related-work disclosure in the cover letter.

## Figures, tables and supplementary material
* Respect the per-type maximum numbers of figures and tables above.

## References
* Reference style not confirmed. Use `references.bib`; stay within the reference cap.

## Key dates (as of 2026-12-19)
* None applicable (rolling submission).

## Sources
* https://academic.oup.com/bioinformaticsadvances/pages/instructions-to-authors
* https://ctan.org/pkg/oup-authoring-template
