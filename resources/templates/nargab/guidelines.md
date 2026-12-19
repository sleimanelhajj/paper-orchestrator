# NAR Genomics and Bioinformatics (OUP) paper-writing guidelines

Instructions for writing a LaTeX paper for *NAR Genomics and Bioinformatics* (Oxford University Press). **Most facts for this journal are unconfirmed: the official instructions page could not be fetched. Check the official page before submitting.**

## Format and template
* **Document class:** `\documentclass[...]{oup-authoring-template}` (OUP generic authoring class, fetched by the LaTeX engine; do not copy class files). Layout options: `contemporary`, `modern` or `traditional`, combined with `large`, `medium`, `mediumone` or `small`; `namedate` switches to author-year citations (default is numbered); `unnumsec` gives unnumbered headings. Keep the option `contemporary,large` unless told otherwise. Do not use `webpdf` (it crops the page and disturbs page counting).
* **Front matter macros:** `\journaltitle`, `\title`, `\author[affil,$\ast$]{...}`, `\address[n]{\orgdiv{}\orgname{}\orgaddress{\street{}\postcode{}\state{}\country{}}}`, `\corresp`, `\abstract{...}`, `\keywords{...}`, then `\maketitle`. Do not use `\city` (undefined in this class).
* **Bibliography:** the official `oup-plain.bst` / `oup-abbrvnat.bst` are not available to the compiler here, so the template uses the standard natbib styles `plainnat (numbered; unconfirmed)` (compatible with the class's natbib). Use `\citep{}` / `\citet{}`. Keep the references in `references.bib`.
* The journal's LaTeX class is unknown; the generic OUP class is assumed, as for other OUP titles (unverified).

## Length
* Not confirmed. Check the official page.

## Abstract
* Not confirmed. Check the official page.

## Review and anonymity
* Not confirmed (likely single-anonymised, as for NAR). Do not anonymize unless the journal says otherwise.

## Required sections and statements
* Not confirmed. Expect, per the NAR family, a data availability statement, conflict of interest and funding statements. The template uses Introduction, Materials and Methods, Results, Discussion, Conclusion.

## Figures, tables and supplementary material
* Not confirmed.

## References
* Not confirmed. Use `references.bib`.

## Key dates (as of 2026-12-19)
* None applicable (rolling submission, unconfirmed).

## Sources
* https://academic.oup.com/nargab/pages/General_Instructions (fetch failed during research)
* https://ctan.org/pkg/oup-authoring-template
