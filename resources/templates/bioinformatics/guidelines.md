# Bioinformatics (OUP) paper-writing guidelines

Instructions for writing an Original Paper for the journal *Bioinformatics* (Oxford University Press).

## Format and template
* **Document class:** `\documentclass[...]{oup-authoring-template}` (OUP generic authoring class, fetched by the LaTeX engine; do not copy class files). Layout options: `contemporary`, `modern` or `traditional`, combined with `large`, `medium`, `mediumone` or `small`; `namedate` switches to author-year citations (default is numbered); `unnumsec` gives unnumbered headings. Keep the option `contemporary,large` unless told otherwise. Do not use `webpdf` (it crops the page and disturbs page counting).
* **Front matter macros:** `\journaltitle`, `\title`, `\author[affil,$\ast$]{...}`, `\address[n]{\orgdiv{}\orgname{}\orgaddress{\street{}\postcode{}\state{}\country{}}}`, `\corresp`, `\abstract{...}`, `\keywords{...}`, then `\maketitle`. Do not use `\city` (undefined in this class).
* **Bibliography:** the official `oup-plain.bst` / `oup-abbrvnat.bst` are not available to the compiler here, so the template uses the standard natbib styles `abbrvnat (author-year, via `namedate`)` (compatible with the class's natbib). Use `\citep{}` / `\citet{}`. Keep the references in `references.bib`.
* A journal-specific layout option is not confirmed; the generic OUP class is used. OUP also accepts format-free submissions; the length limits still apply.
* Reference style is not stated on the author page; author-year is used here (unconfirmed). The class also supports numbered citations (drop `namedate`, use `plainnat`).

## Length
* **Original Paper: up to 7 pages (about 5,000 words excluding figures).** Application Note: up to 4 pages (about 2,600 words, or 2,000 words plus one figure). Review: 3-8 pages.
* Check the compiled page count against the limit.

## Abstract
* Structured abstract is not detailed in the fetched guidelines. The journal historically uses Motivation, Results, Availability and Implementation, Contact, Supplementary Information (unverified); the template uses these headings.
* The software URL must appear in the Availability part of the abstract. Application Notes must mention supplementary material in the abstract.

## Review and anonymity
* Single-anonymised (typically 3 reviewers): author names are visible; do not anonymize.

## Required sections and statements
* Abstract, Introduction, Methods, Results, Discussion, Conclusion (Conclusion unverified), References.
* Methods for machine-learning papers must include a dedicated subsection on training data, cross-validation and the independent test set.
* **Data availability statement (mandatory).**
* **Code/software availability:** free, stable URL, archived in Zenodo or Figshare, URL also in the abstract.
* AI-use disclosure in the cover letter and in Methods or Acknowledgements.
* CRediT author contributions, ORCID, conflict of interest, funding, preprint statement.

## Figures, tables and supplementary material
* Word limits exclude figures; Application Notes allow one figure within the word limit. Third-party figures need permission. Follow accessibility guidance (C4DISC).

## References
* Cite datasets with a "[dataset]" tag plus DOI or accession. Use `references.bib`.

## Key dates (as of 2026-12-19)
* None applicable (rolling submission).

## Sources
* https://academic.oup.com/bioinformatics/pages/author-guidelines
* https://ctan.org/pkg/oup-authoring-template
