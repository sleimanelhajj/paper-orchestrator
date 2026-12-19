# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(Electron desktop app for Windows; the UI is a React renderer, so web design rules apply. Window ~1240×820, minimum 980×680.)

## Users

The owner and their research colleagues: researchers and graduate students drafting conference or journal papers from their own experiments, each on their own Windows laptop. They know their research deeply but are not necessarily comfortable with command-line tools. They start a paper, then leave it running for many minutes while doing other work, and come back to check progress or collect the PDF.

## Product Purpose

Turn a research idea plus an experimental log into a complete LaTeX paper and PDF, using a multi-agent pipeline ported from Google's PaperOrchestra: outline → literature search ‖ figure generation → section writing → reviewer-style refinement → compiled PDF. Success: a draft paper the researcher can edit and submit, produced without API keys, on the AI plan they already pay for.

## Positioning

Runs on the user's own Claude or ChatGPT subscription through the official Claude Code and Codex programs already on their computer, with no API keys and no server. The user switches provider per paper. Every reference comes from real Semantic Scholar/OpenAlex results; citations that don't match a real paper are removed.

## Operating Context

- Full papers use an idea and an experimental log supplied by the user or drafted from the materials folder. Reviews accept a single prompt and an optional context folder.
- Both workflows can analyze open and user-supplied PDFs, filter web searches to open access and show citation coverage. Library opens title-named copies inside run folders.
- Outputs: one folder per run inside a user-chosen output folder, with `final_paper.pdf`, the LaTeX source, references and figures.
- A run takes many minutes and makes dozens of model calls; several agents run in parallel. Users watch progress, stop runs, and revisit past runs.
- First run requires setup: Claude Code and/or Codex signed in, LaTeX (tectonic), optionally Python with matplotlib for generated plots.
- Templates include venue-specific kits and searchable subject-based draft profiles. Literature reviews require only a question, provider and output location.
- The Welcome screen links to both workflows and the Help Center. The built-in guides work offline. Ask AI uses the selected plan.

## Capabilities and Constraints

- Screens: Setup (tool checks, install, sign-in), New paper, Run (live stages, agents at work, log, stop), Runs (history), Settings (provider, model per role per provider, output folder, Semantic Scholar key, rounds, parallelism, tool paths), Skills (upload Claude skills).
- Roles: planner, critic, writer, researcher, plotter, fast. Each role maps to a model per provider.
- Skills: users upload Claude skills (a SKILL.md, a skill folder, or a .zip; plain .md/.txt also accepted), e.g. an AI-humanizer skill. Enabled skills apply to the writing and refinement stages only.
- Usage counts against the user's plan; long runs can hit plan limits. One run at a time.
- Must work offline apart from the AI CLIs and literature APIs: no web fonts or CDNs.
- Installer is unsigned (Windows SmartScreen warning). Auto-updates from GitHub Releases.

## Brand Commitments

- Name: Paper Orchestrator. App icon: a paper page with a conductor's baton on deep ink blue (build/icon.png).
- Derived from Google's PaperOrchestra (Apache-2.0); must keep attribution and must not imply affiliation with Google, Anthropic or OpenAI.

## Evidence on Hand

- Sample materials: examples/sample-materials (fictional "ConGate" study).
- No testimonials, usage numbers or benchmarks exist; do not invent any.

## Product Principles

1. The researcher's own work and accounts: no API keys, no servers, files stay on their machine.
2. Long runs must stay legible: what is happening now, what is done, what it costs, and how to stop.
3. Honest output: real citations only, clear errors that say what to do next.
4. Setup should never require a terminal.

## Accessibility & Inclusion

No specific standard set; meet WCAG 2.1 AA contrast and full keyboard operability as a baseline.
