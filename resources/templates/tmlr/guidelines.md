# TMLR paper-writing guidelines

## Format and template
- Use `\documentclass[10pt]{article}` with `\usepackage{tmlr}` (official TMLR style; `tmlr.bst`, `fancyhdr.sty`, `math_commands.tex` are included).
- Keep the default option for submission: the paper is anonymous. Non-anonymous submissions are rejected without review. After acceptance use `\usepackage[accepted]{tmlr}` (and set `\month`, `\year`, `\openreview`); `[preprint]` de-anonymizes for preprint servers (these options are from the template file, not re-verified on the web page).

## Length
- No page limit. Unusually long papers (excluding the appendix) may be slower to review, so keep the main text concise. An appendix may follow the references.

## Abstract
- Abstract requirements are not confirmed. Write one paragraph.

## Review and anonymity
- Double-blind (explicit). Do not include author names, affiliations, acknowledgments, funding or identifying links in the submission; cite your own prior work in the third person.

## Required sections and statements
- Sections used: Introduction, Related Work, Methodology, Experiments, Conclusion.
- Broader Impact Statement: required only if the work carries a significant risk of harm; otherwise delete that section.
- Submission form (user to complete): AE suggestions, IRB/human subjects, funding, competing interests; complete OpenReview profiles (conflicts, history).
- Acknowledgments and funding are added only after acceptance.

## Figures, tables and supplementary material
- Figure requirements are not confirmed. Put files in `figures/`.

## References
- Author-year via `tmlr.bst` with natbib (assumed, not verified): `\bibliographystyle{tmlr}`, `\bibliography{references}`.

## Key dates (as of 2026-12-19)
- TMLR accepts submissions on a rolling basis; no deadlines are given in the research.

## Sources
- https://jmlr.org/tmlr/author-guide.html
- https://github.com/JmlrOrg/tmlr-style-file
