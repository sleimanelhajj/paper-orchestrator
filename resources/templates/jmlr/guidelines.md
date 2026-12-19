# JMLR paper-writing guidelines

## Format and template
- Use `\documentclass[twoside,11pt]{article}` with `\usepackage{jmlr2e}` (official JMLR style). It loads natbib and sets `plainnat`. Do not alter the layout.
- Fill in `\jmlrheading` (leave values as placeholders; JMLR fills them) and `\ShortHeadings{running title}{author last names}`.
- Submission is a PDF under 5 MB.

## Length
- Papers over 35 pages including appendices take longer to review and may be rejected; over 50 pages need a justification in the cover letter. Aim for at most 35 pages including appendices.

## Abstract
- At most 200 words, plus 5 keywords. Running title at most 50 characters.

## Review and anonymity
- Review type is not stated on the author-info page (JMLR is commonly single-blind with an action editor; unverified). The template is non-anonymous.

## Required sections and statements
- Title page (corresponding author, running title, keywords, abstract), body, then Acknowledgments and Disclosure of Funding (funding and competing interests, via `\acks`), appendices, references.
- Cover letter (user to prepare): overlapping prior publications, co-author consent, conflicts of interest, 3-5 suggested action editors, 3-5 suggested reviewers, keywords. Plus an originality statement.
- A code release form is needed if an appendix includes code.

## Figures, tables and supplementary material
- Figure requirements are not confirmed — check the official page. Put files in `figures/`.

## References
- Author-year via natbib (`plainnat`, `\citep`/`\citet`); this is assumed from the style and not verified. Use `\bibliography{references}`.

## Key dates (as of 2026-12-19)
- JMLR accepts submissions on a rolling basis; no deadlines are given in the research.

## Sources
- https://jmlr.org/author-info.html
- https://github.com/JmlrOrg/jmlr-style-file
