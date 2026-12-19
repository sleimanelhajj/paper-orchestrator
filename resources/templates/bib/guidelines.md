# Briefings in Bioinformatics (OUP) paper-writing guidelines

Instructions for writing a LaTeX paper for *Briefings in Bioinformatics* (Oxford University Press).

## Format and template
* **Document class:** `\documentclass[...]{oup-authoring-template}` (OUP generic authoring class, fetched by the LaTeX engine; do not copy class files). Layout options: `contemporary`, `modern` or `traditional`, combined with `large`, `medium`, `mediumone` or `small`; `namedate` switches to author-year citations (default is numbered); `unnumsec` gives unnumbered headings. Keep the option `contemporary,large` unless told otherwise. Do not use `webpdf` (it crops the page and disturbs page counting).
* **Front matter macros:** `\journaltitle`, `\title`, `\author[affil,$\ast$]{...}`, `\address[n]{\orgdiv{}\orgname{}\orgaddress{\street{}\postcode{}\state{}\country{}}}`, `\corresp`, `\abstract{...}`, `\keywords{...}`, then `\maketitle`. Do not use `\city` (undefined in this class).
* **Bibliography:** the official `oup-plain.bst` / `oup-abbrvnat.bst` are not available to the compiler here, so the template uses the standard natbib styles `plainnat (numbered, the class default)` (compatible with the class's natbib). Use `\citep{}` / `\citet{}`. Keep the references in `references.bib`.
* A journal-specific layout option is not confirmed. Reference style: not confirmed; numbered is used here.

## Length
* Length limit: not confirmed (the page could not be read in full). Check the official page. Article types (e.g. Problem Solving Protocol, Review, Case Study) are unverified.

## Abstract
* Not confirmed. Check the official page for structure and word limit.

## Review and anonymity
* Single-anonymised (typically 3 reviewers): author names are visible; do not anonymize.

## Required sections and statements
* Section list: not confirmed; the template uses Introduction, Methods, Results, Discussion, Conclusion.
* **Data availability statement (required).**
* ORCID at submission; conflict of interest disclosure.
* AI-use disclosure in the cover letter and in Methods or Acknowledgements.
* Disclose related preprints/publications in the cover letter.

## Figures, tables and supplementary material
* Not confirmed (third-party permissions and accessibility guidance apply). Check the official page.

## References
* Cite online data and software in full in the reference list. Use `references.bib`.

## Key dates (as of 2026-12-19)
* None applicable (rolling submission).

## Sources
* https://academic.oup.com/bib/pages/General_Instructions
* https://ctan.org/pkg/oup-authoring-template
