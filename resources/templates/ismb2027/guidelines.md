# ISMB/ECCB 2027 (Proceedings Track) paper-writing guidelines

Instructions for writing a LaTeX proceedings paper for ISMB/ECCB 2027. Accepted proceedings papers appear in the journal *Bioinformatics* (Oxford University Press).

## Format and template
* **Document class:** `\documentclass[...]{oup-authoring-template}` (OUP generic authoring class, fetched by the LaTeX engine; do not copy class files). Layout options: `contemporary`, `modern` or `traditional`, combined with `large`, `medium`, `mediumone` or `small`; `namedate` switches to author-year citations (default is numbered); `unnumsec` gives unnumbered headings. Keep the option `contemporary,large` unless told otherwise. Do not use `webpdf` (it crops the page and disturbs page counting).
* **Front matter macros:** `\journaltitle`, `\title`, `\author[affil,$\ast$]{...}`, `\address[n]{\orgdiv{}\orgname{}\orgaddress{\street{}\postcode{}\state{}\country{}}}`, `\corresp`, `\abstract{...}`, `\keywords{...}`, then `\maketitle`. Do not use `\city` (undefined in this class).
* **Bibliography:** the official `oup-plain.bst` / `oup-abbrvnat.bst` are not available to the compiler here, so the template uses the standard natbib styles `abbrvnat (author-year, via `namedate`)` (compatible with the class's natbib). Use `\citep{}` / `\citet{}`. Keep the references in `references.bib`.
* The ISCB call links to the OUP generic authoring template (not the old `bioinfo.cls`). A journal-specific layout option for Bioinformatics is not confirmed; the generic class is used.
* Do not change fonts, spacing or margins: this is grounds for rejection.
* Reference style is not stated by the call ("check the official page"); author-year is used here as the Bioinformatics house style (unconfirmed).

## Length
* **Hard limit: 9 pages INCLUDING author information, abstract, figures, tables and the bibliography.** EasyChair rejects longer submissions. (It is not 7 pages.)
* Check the compiled page count against 9 after every revision.

## Abstract
* Structured, **maximum 250 words**, with these headings in order: **Motivation**, **Results**, **Availability and Implementation**, **Contact**, **Supplementary Information** (only if applicable).
* Availability and Implementation must give the URL of the public code repository.

## Review and anonymity
* Single-blind: reviewers see author names; do NOT anonymize. Include author and affiliation information and select a corresponding author.
* Submission is via EasyChair: choose a 1st and 2nd area and up to 3 COSIs.
* The ISCB acceptable-use policy for large language models applies (2026 call); disclose AI-tool use as the policy requires.

## Required sections and statements
* **Public code repository (e.g. GitHub), linked in Availability and Implementation, is mandatory.** Missing code or reproducibility is grounds for rejection.
* Data availability statement.
* For machine-learning papers: a dedicated Methods subsection on training data, cross-validation sets, the independent test set and how homology between splits is handled.
* Alt text for every image (use `\Description`-style alt text or the figure caption as the venue requires; every figure needs one).
* Section order: Introduction, Methods, Results, Discussion, Conclusion, then Availability and Implementation, Funding, Conflict of interest.

## Figures, tables and supplementary material
* Figures and tables count toward the 9 pages.
* Supplementary material is optional and discouraged; include only if essential, as a separate file uploaded in EasyChair. It is published as received by OUP.

## References
* Counted within the 9 pages. Cite with natbib commands; use `references.bib`. Cite datasets and software fully.

## Key dates (as of 2026-12-19)
* Proceedings submission deadline: **14 January 2027**.
* Notification: 2 March 2027.
* Publication fee: USD 700 in the 2026 edition; the 2027 fee is not confirmed.

## Sources
* https://easychair.org/cfp/ismbeccb2027
* https://www.iscb.org/ismb2026/call-for-submissions/proceedings
* https://academic.oup.com/bioinformatics/pages/author-guidelines
* https://ctan.org/pkg/oup-authoring-template
