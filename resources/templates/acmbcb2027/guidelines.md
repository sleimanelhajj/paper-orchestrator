# ACM-BCB 2027 paper-writing guidelines

## Format and template
* ACM `acmart`, double-column sigconf: `\documentclass[sigconf,anonymous,review]{acmart}`, bibliography style `ACM-Reference-Format`. The CFP points to the "ACM Proceedings Primary Article Template" but does not state the exact option string (not confirmed — check the official page).
* Submission copy: `\setcopyright{none}` and `\settopmatter{printacmref=false}` remove the copyright and reference-format blocks.
* Provide CCS concepts (`\ccsdesc`) and `\keywords{}` as acmart expects.
* Follow the ACM generative AI policy.

## Length
* **8-10 pages including references.** Appendices may follow the references beyond the limit (reviewers are not obliged to read them).

## Abstract
* Abstract length is not stated (not confirmed — check the official page). Use the acmart `abstract` environment, one paragraph.

## Review and anonymity
* **Double-blind** (acmart `anonymous` option). The author list must be final at submission.
* Anonymize acknowledgements, grants, and code/dataset links. Cite your own prior work in the third person.

## Required sections and statements
* Ethics/IRB basis statement for patient or human-subject work (section "Ethics Statement").
* Section order used: Introduction, Related Work, Methods, Results, Discussion, Ethics Statement, Conclusion.

## Figures, tables and supplementary material
* Figure/table limits are not stated (not confirmed). Optional appendices after the references must be anonymized.

## References
* ACM reference format (`ACM-Reference-Format.bst`, numbered). The style is not named in the CFP; it is the acmart default. References count toward the 8-10 pages.

## Key dates (as of 2026-12-19)
* Abstract pre-registration 19 Mar 2027; full paper 26 Mar 2027; notification 28 May 2027; camera-ready 25 Jun 2027; conference 10-13 Aug 2027 (UMass Boston).

## Sources
* https://acmbcb.hosting.acm.org/
* https://acmbcb.hosting.acm.org/research.php
* https://www.acm.org/publications/proceedings-template
