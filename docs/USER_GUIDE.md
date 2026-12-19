# Paper Orchestrator: User Guide

**Welcome** opens at launch. Use **Literature review** when you have a question. Choose **New paper** when you have research notes and results. You can visit **Help Center** during setup without losing your form entries in this session.

## 1. Install

1. Open the [latest release](https://github.com/sleimanelhajj/paper-orchestrator/releases/latest) and download `Paper-Orchestrator-Setup-<version>.exe`.
2. Double-click it. If Windows shows "Windows protected your PC", click **More info**, then **Run anyway** (the installer is not yet code-signed).
3. Choose an install folder (or keep the default) and finish. A **Paper Orchestrator** shortcut appears on your desktop and the app opens.

## 2. First-run setup

Open the **Setup** screen. Each item shows a green check when ready.

- **Claude**: needs the Claude Code tool signed in to your Claude account. Follow the on-screen steps if it shows "missing" or "not signed in".
- **ChatGPT**: needs the Codex tool signed in with "Sign in with ChatGPT".
- You only need **one** of these. Set up both if you want to switch.
- **LaTeX** is required for full papers. The install button downloads Tectonic. Reviews and help work without it.
- **Python with matplotlib** (optional): lets the app draw plots from your results.

## 3. Run a literature review

1. Enter a question such as “How do cold-start evaluation splits affect reported accuracy in drug–target prediction?”
2. Optionally describe populations, datasets, methods, comparison groups or exclusions. Leave the start year empty to include older records. The cutoff includes the selected month. A record with only a year uses year-level precision.
3. Select up to 10, 20 or 40 sources, a provider and a save folder. Select **Start review**. No experiment files are required.
4. Follow the search plan, search results, synthesis and report stages. Keep the app open. **Stop run** preserves files already written.
5. In **Runs**, select **Open review**. Click a citation number to jump to its reference. A title opens the DOI or arXiv page when available, or a title search. Print from the browser to save a PDF.

The researcher screens abstracts from Semantic Scholar and falls back to OpenAlex. Records without dates or abstracts are excluded. The source count is a maximum. Searches can miss relevant papers. Verify claims against primary sources. Use a separately documented protocol for systematic reviews.

| Review file | Use |
|---|---|
| `review.html` | Read or print the linked report |
| `review.md` | Revise the text in an editor |
| `references.bib` | Import selected references |
| `sources.json` | Match source numbers to citation keys and records |
| `search.json` | Inspect queries, filters and the screened candidates |

## 4. Write a full paper

### Prepare your materials

Create a folder, for example `my-paper`, containing:

- `idea.md`: what problem you address, your hypothesis, your method, your contributions.
- `experimental_log.md`: your setup, result tables with real numbers, ablations, and observations.
- `figures/` (optional): figures you already have.

The more concrete your numbers and method details, the better the paper. Use `examples/sample-materials` as a template.

### Start writing

1. Choose your **materials folder**.
2. Choose the **output folder** where papers should be saved.
3. Pick a provider and open **Venue template**. Search by name, acronym, subject or ISSN. Filter by conference or journal, field, and format. **Venue kits** include specific instructions. **Drafts** use shared layouts and field-based sections. Check the latest official author instructions in both cases. AAAI-27 needs pdfLaTeX through MiKTeX or TeX Live.
4. Press **Start writing**. Watch the outline, literature search, plots, writing and revision stages.
5. When done, open the output folder to find the PDF and the LaTeX source.

A run can take a while and makes many model calls, which count against your plan.

## 5. Choosing models

In **Settings** you can change which model handles each role (planner, critic, writer, researcher, plotter, fast). Defaults for Claude: opus for planning and critique, sonnet for writing, research and plotting, haiku for small tasks. Cheaper models save plan usage; stronger ones usually give better papers.

## 6. Get help

Open **Help Center** and type keywords to search built-in guides offline. To request an AI answer, choose a provider, type a question and select **Ask AI**. Each request starts fresh using your question and the app guide. The app does not attach your paper files or logs. Leave out private information. Use **Stop answer** to cancel.

### Troubleshooting

- **"Usage limit reached"**: your plan's limit was hit. Wait for it to reset, or switch provider.
- **Not signed in**: sign in to the Claude Code or Codex tool again, then re-check Setup.
- **No PDF produced**: make sure LaTeX shows as installed; open the run log for the compile error.
- **Updates**: the app checks GitHub Releases and offers new versions automatically.

## 7. Important

The output is a draft. Check every claim, number and citation yourself before submitting, and follow your venue's policy on AI-assisted writing.
