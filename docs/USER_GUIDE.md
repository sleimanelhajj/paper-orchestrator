# Paper Orchestrator: User Guide

A step-by-step guide for researchers. No programming needed.

## 1. Install

1. Open the [latest release](https://github.com/sleimanelhajj/paper-orchestrator/releases/latest) and download `Paper-Orchestrator-Setup-<version>.exe`.
2. Double-click it. If Windows shows "Windows protected your PC", click **More info**, then **Run anyway** (the installer is not yet code-signed).
3. Choose an install folder (or keep the default) and finish. A **Paper Orchestrator** shortcut appears on your desktop and the app opens.

## 2. First-run setup

Open the **Setup** screen. Each item shows a green check when ready.

- **Claude**: needs the Claude Code tool signed in to your Claude account. Follow the on-screen steps if it shows "missing" or "not signed in".
- **ChatGPT**: needs the Codex tool signed in with "Sign in with ChatGPT".
- You only need **one** of these. Set up both if you want to switch.
- **LaTeX**: press the install button. It downloads a small LaTeX engine (tectonic). Required for the PDF.
- **Python with matplotlib** (optional): lets the app draw plots from your results.

## 3. Prepare your materials

Create a folder, for example `my-paper`, containing:

- `idea.md`: what problem you address, your hypothesis, your method, your contributions.
- `experimental_log.md`: your setup, result tables with real numbers, ablations, and observations.
- `figures/` (optional): figures you already have.

The more concrete your numbers and method details, the better the paper. Use `examples/sample-materials` as a template.

## 4. Run

1. Choose your **materials folder**.
2. Choose the **output folder** where papers should be saved.
3. Pick the **provider** (Claude or ChatGPT) and the **LaTeX template** (CVPR or ICLR style).
4. Press **Start**. You will see each stage progress: outline, literature and plots, writing, refinement.
5. When done, open the output folder to find the PDF and the LaTeX source.

A run can take a while and makes many model calls, which count against your plan.

## 5. Choosing models

In **Settings** you can change which model handles each role (planner, critic, writer, researcher, plotter, fast). Defaults for Claude: opus for planning and critique, sonnet for writing, research and plotting, haiku for small tasks. Cheaper models save plan usage; stronger ones usually give better papers.

## 6. Troubleshooting

- **"Usage limit reached"**: your plan's limit was hit. Wait for it to reset, or switch provider.
- **Not signed in**: sign in to the Claude Code or Codex tool again, then re-check Setup.
- **No PDF produced**: make sure LaTeX shows as installed; open the run log for the compile error.
- **Updates**: the app checks GitHub Releases and offers new versions automatically.

## 7. Important

The output is a draft. Check every claim, number and citation yourself before submitting, and follow your venue's policy on AI-assisted writing.
