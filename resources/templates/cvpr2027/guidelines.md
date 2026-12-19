# CVPR 2027 paper-writing guidelines

## Format and template
* Use the official author-kit style `cvpr.sty` (included, unmodified) with `preamble.tex` and the bibliography style `ieeenat_fullname.bst`. Document class: `\documentclass[10pt,twocolumn,letterpaper]{article}` with `\usepackage[review]{cvpr}` (REVIEW mode). Switch to plain `\usepackage{cvpr}` only for the camera-ready.
* Two-column, 10 pt. Load extra packages in `preamble.tex` (before hyperref). Keep hyperref with `pagebackref` as in the template.
* Do not change margins, fonts or spacing.

## Length
* **Main paper: at most 8 pages including figures and tables.** Only the references and the LLM Usage Statement may go beyond page 8. Supplementary material is a separate optional file, not part of the 8 pages.

## Abstract
* One paragraph, set by the template (10 pt, single-spaced, fully justified). No word limit confirmed (not confirmed - check the official page).

## Review and anonymity
* Double-blind. Keep "Anonymous CVPR submission / Paper ID" as the author block. Do not reveal identity in text, figure content, acknowledgments or links; cite your own earlier work in the third person. Review mode also prints the paper ID and line numbers (do not reference line numbers).
* All authors need complete OpenReview profiles (done on the submission site).

## Required sections and statements
* **LLM Usage Statement** (required, even if no LLM was used): a section after the main text and before the references. It does not count towards the 8 pages.
* For human or animal subjects include the IRB/ethics and consent statements.

## Figures, tables and supplementary material
* Figures in `figures/`; they must stay legible in grayscale and when printed; use `\includegraphics[width=\linewidth]{...}` in a column, `figure*` for full width.
* Supplementary material is optional (videos, proofs, extra experiments, anonymized code); no external links that expand the paper's content.

## References
* Numbered IEEE-style references via `ieeenat_fullname.bst`. Do not include URLs in the references. Cite with `\cite{key}`.

## Key dates (as of 2026-12-19)
* Abstract Nov 10, 2026; paper Nov 16, 2026 (no extensions) - both past. Rebuttal date not listed (not confirmed).

## Sources
* https://cvpr.thecvf.com/Conferences/2027/AuthorGuidelines
* https://cvpr.thecvf.com/Conferences/2027/CallForPapers
* Official kit: https://media.eventhosts.cc/Conferences/CVPR2027/author-kit-CVPR2027-v1-latex.zip
