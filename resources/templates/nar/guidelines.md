# Nucleic Acids Research (OUP) paper-writing guidelines

Instructions for writing a LaTeX paper for *Nucleic Acids Research* (NAR, Oxford University Press). Article types include Standard research article, Methods, Database, Web Server and Critical Review.

## Format and template
* **Document class:** `\documentclass[...]{oup-authoring-template}` (OUP generic authoring class, fetched by the LaTeX engine; do not copy class files). Layout options: `contemporary`, `modern` or `traditional`, combined with `large`, `medium`, `mediumone` or `small`; `namedate` switches to author-year citations (default is numbered); `unnumsec` gives unnumbered headings. Keep the option `contemporary,large` unless told otherwise. Do not use `webpdf` (it crops the page and disturbs page counting).
* **Front matter macros:** `\journaltitle`, `\title`, `\author[affil,$\ast$]{...}`, `\address[n]{\orgdiv{}\orgname{}\orgaddress{\street{}\postcode{}\state{}\country{}}}`, `\corresp`, `\abstract{...}`, `\keywords{...}`, then `\maketitle`. Do not use `\city` (undefined in this class).
* **Bibliography:** the official `oup-plain.bst` / `oup-abbrvnat.bst` are not available to the compiler here, so the template uses the standard natbib styles `plainnat (numbered; NAR traditionally uses numbered references, unconfirmed)` (compatible with the class's natbib). Use `\citep{}` / `\citet{}`. Keep the references in `references.bib`.
* Two template routes exist: a NAR-specific Overleaf template (class `NAR`) and the generic OUP class. Which is current official is NOT confirmed; the generic OUP class is used here because the `NAR` class is not available to the compiler.

## Length
* Not confirmed (the manuscript-preparation section was not retrieved). Check https://academic.oup.com/nar/pages/submission_online.

## Abstract
* Not confirmed. Check the official page.

## Review and anonymity
* Single-anonymised, typically 2 reviewers; authors must suggest at least 6 reviewers. Do not anonymize.

## Required sections and statements
* Section list: not confirmed; the template uses Introduction, Materials and Methods, Results, Discussion, Conclusion.
* **Data availability statement (all papers); code deposited in Zenodo or Figshare with a DOI.**
* Author contributions (CRediT encouraged), conflict of interest, ORCID.
* Ethics statements in Methods for human or animal work.
* AI-use disclosure.
* Software, databases and web servers must be freely available without login for at least 5 years.
* Funding for the open-access charge goes in the Acknowledgements.

## Figures, tables and supplementary material
* Corrections to figures are not allowed at proof stage. Upload third-party permissions at submission.

## References
* Use `references.bib`.

## Key dates (as of 2026-12-19)
* None applicable (rolling submission).

## Sources
* https://academic.oup.com/nar/pages/submission_online
* https://www.overleaf.com/latex/templates/template-for-nucleic-acids-research-nar-journal/xvmjtsjzjnxm
* https://ctan.org/pkg/oup-authoring-template
