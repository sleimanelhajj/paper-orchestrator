# BMC Bioinformatics paper-writing guidelines

## Format and template
* The official route is the Springer Nature LaTeX template (`sn-jnl` class with `sn-basic` / `sn-vancouver-num` reference options), which is not available to tectonic. This skeleton approximates it with `article`, `setspace` double spacing, `lineno` line numbers and numbered references (`vancouver`). The PDF is compiled with pdfLaTeX; all editable source files must be uploaded; Word/RTF also accepted.
* Keep the skeleton's section markers intact and write only between them.

## Length
* Word/page limit: not confirmed — check the official page.
* Figure legends: at most 300 words; figure and table titles: at most 15 words. Double line spacing, line numbers and page numbers are required (BMC general page).

## Abstract
* Structured abstract: **Background, Results, Conclusions** (Methods for some article types). This is from general BMC knowledge and is not verified for this journal.
* Add keywords after the abstract.

## Review and anonymity
* Not confirmed (BMC default is single-anonymised with an optional double-anonymised route) — check the official page. Do not anonymize unless asked.

## Required sections and statements
* Order used in the skeleton: Abstract, Keywords, main sections, Declarations, References.
* Declarations: Ethics approval and consent to participate, Consent for publication, **Availability of data and materials** (for software: project name, home page, archived DOI, operating system, programming language, other requirements, licence, non-academic restrictions), **Competing interests**, **Funding**, **Authors' contributions**, Acknowledgements. Code availability must also be stated.

## Figures, tables and supplementary material
* Legends under 300 words, titles under 15 words. Tables must be real table objects, not images. Put all URLs and datasets in the reference list.

## References
* Numbered, BMC/Index Medicus journal abbreviations. Cite with `\cite{key}`.

## Key dates (as of 2026-12-19)
* No dates in the research; submissions are continuous.

## Sources
* https://bmcbioinformatics.biomedcentral.com/submission-guidelines/preparing-your-manuscript
* https://link.springer.com/journal/12859
* https://www.springernature.com/gp/authors/campaigns/latex-author-support
