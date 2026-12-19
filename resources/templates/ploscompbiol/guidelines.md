# PLOS Computational Biology paper-writing guidelines

## Format and template
* PLOS provides a LaTeX template zip (`PLOS_latex_template.zip`, believed to use `plos2015.bst`; the exact bst name is not confirmed). This skeleton approximates it with `article` and a numbered style available to tectonic (`vancouver`). Initial submission is a PDF (text, legends, tables, references); Word/RTF/PDF are also accepted, so the format is effectively flexible.
* Keep the skeleton's section markers intact and write only between them.

## Length
* **No word or figure limits for Research Articles.** Software papers: under 3,500 words.
* Article types: Research Article (also Software, Methods, Education).

## Abstract
* **Abstract: at most 300 words**, no citations.
* **Author summary: 150-200 words**, first person, non-technical, placed right after the abstract (its own marked block in the skeleton).

## Review and anonymity
* Review type not confirmed on the fetched page (PLOS default is single-anonymised). Do not anonymize.

## Required sections and statements
* Order: Title, Authors, Affiliations, Abstract, Author summary, Introduction, Results, Discussion, Materials and Methods, Acknowledgments, References. Results and Discussion may be combined; Methods may precede Results with justification. Supporting-information captions go at the end.
* Required statements: **Data Availability Statement** (data and code, with DOI/accession), **Financial Disclosure** (grant numbers, funder role), Competing interests, Ethics statements (in Methods), Author contributions (CRediT), ORCID for the corresponding author, declaration of related manuscripts.

## Figures, tables and supplementary material
* Cite figures in order, labelled "Fig"; place captions after the paragraph that first cites them; tables labelled above. Figures are 300-600 dpi, supplied as separate files at revision (not embedded in the PDF per the LaTeX page). Supporting information is cited as S1 Fig, S1 Table, etc.

## References
* Numbered Vancouver (ICMJE) style in square brackets; list the first 6 authors then et al. Cite with `\cite{key}`.

## Key dates (as of 2026-12-19)
* No dates in the research; submissions are continuous.

## Sources
* https://journals.plos.org/ploscompbiol/s/submission-guidelines
* https://journals.plos.org/ploscompbiol/s/latex
