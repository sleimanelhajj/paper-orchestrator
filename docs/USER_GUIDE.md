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

### Choose writing skills

**Thesis Writing** helps plan the argument and link claims to evidence. **Academic Humanizer** guides the final wording and asks the model to preserve technical details. Both are built in and enabled by default. They work within existing writing calls. Verify facts, formulas, figures and citations yourself.

Open **Skills** to preview the actual instructions, upload a Markdown or text file, a skill folder or a ZIP, and switch each skill on or off. New uploads start enabled. Switches persist across restarts. You can remove uploads. The app sends selected skill text to your AI provider and does not execute scripts from the skill.

On **New paper** or **Literature review**, click a skill name to change it for that form. A check mark means it is selected. This leaves your saved defaults unchanged.

## 3. Run a literature review

1. In **Review prompt**, write your question, scope and exclusions together. For example, “Which evaluation methods work best for small datasets? Compare studies since 2020 and exclude simulations.”
2. Optionally paste a path into **Context folder** or use **Browse**. Set a start year if needed and an inclusive cutoff month. Dates apply to web results.
3. Select up to 10, 20 or 40 sources, a provider and a save folder. Select **Start review**. No experiment files are required.
4. Follow the search plan, search results, synthesis and report stages. Keep the app open. **Stop run** preserves files already written.
5. In **Runs**, select **Open review**. Click a citation number to jump to its reference. A title opens the DOI or arXiv page when available, or a title search. Print from the browser to save a PDF.

The researcher searches Semantic Scholar and OpenAlex. Search records need a date and either an abstract or an accessible PDF. The source count is a maximum. Verify claims against primary sources. Use a separately documented protocol for systematic reviews.

### Search depth and prompts

The app accepts long review prompts and displays the character count. Your provider still sets a context limit for the combined prompt, source material and responses. To reuse a saved question, clear the prompt and select **Use last prompt**. This loads text from your last completed review. Choose any files, dates and options again.

**Thorough review** is on by default. It searches Semantic Scholar and OpenAlex, uses a separate six-month window ending at your cutoff or the current date, and follows references and citations of up to four selected studies with DOIs. It rechecks the draft against the supplied evidence. This can take more time and more AI calls. Clear it for a shorter search and one synthesis pass. Check `search.json` for the actual queries, coverage and failed searches.

**Require full text for every source** excludes abstracts and partial texts. The agent tries additional relevant studies when available. Check `excluded.json` and `run.log` for gaps. A full-text restriction can reduce coverage and introduce availability bias. It applies to attachments, too. **Only open-access web results** filters discovery based on what the indexes report.

### Paper sources in either workflow

- Leave **Download and analyze open papers** checked to read open copies of selected papers. The app checks article links, publisher PDF metadata, OpenAlex, Europe PMC and PubMed Central. It can read a repository text file if a PDF is unavailable. Turn it off to use web abstracts only. PDF reading can use several additional model calls per paper.
- Select **Only open-access web results** to filter web records. An open record can lack a usable PDF. The app uses an available abstract if the PDF cannot be read. It skips web results with neither.
- Use **Add PDFs** for up to 20 local papers, including papers obtained through your institution that you can share with your AI provider. They count toward the review limit. They are included independently of web dates and access filters. Verify their title, authors and other citation details. Provide searchable copies of scanned or password-protected documents.
- In **Library**, search for a paper or run title. Choose **Open PDF** or **Open text**. Copies are stored under `papers` in the run folder. The filename uses the title, with Windows-incompatible characters removed and long names shortened to fit the path. Duplicate names get a number. Attached papers use the PDF title or original filename.
- Check `evidence.txt` for reading notes and coverage next to each citation key. **Full text** means the researcher received extracted text from every page or the complete repository text. **Partial text** means some pages had no text or the reader reached its 100-page or 220,000-character limit. **Abstract only** means only the abstract and metadata were used. Each PDF can be up to 75 MB. Verify visual content separately, including figures, scans and image-based tables.

### Folder context

Use **Context folder** for background. To make a PDF a citable source, use **Add PDFs**. The review and automatic materials options read excerpts from up to 30 files, 48,000 characters total, including subfolders. Supported formats include Markdown, plain text, CSV, TSV, JSON, YAML, RST, TeX, logs, DOCX and text-based PDFs. Check `context.json` for filenames and excerpt sizes. Only select folders whose contents you can share with your provider. Keep credentials and sensitive material out of the folder. Search terms derived from the project go to academic search services.

| Review file | Use |
|---|---|
| `review.html` | Read or print the linked report |
| `review.md` | Revise the text in an editor |
| `references.bib` | Import selected references |
| `sources.json` | Match source numbers to citation keys and records |
| `search.json` | Inspect queries, filters and the screened candidates |

## 4. Write a full paper

### Prepare your materials

Select a research folder and check **Let the agent draft my idea and experimental log** to prepare both inputs from that folder. The planner saves `idea.md` and `experimental_log.md` in the new run’s `raw_materials` folder and proceeds to the outline. It is instructed to flag missing results. Compare both drafts with your original records.

For manual control, leave the checkbox off and create a folder containing these files.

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

Open **Help Center** to search the offline guides. For step-by-step assistance on the current screen, select **Ask AI** in the lower-right corner. Choose your provider, enter a question and press **Send**. Press **Stop** to cancel an answer or **Clear chat** to reset the conversation. Your provider receives the guide, screen name, current question and up to three prior exchanges. Paper files and logs are excluded. Leave out private information.

### Troubleshooting

- **"Usage limit reached"**: your plan's limit was hit. Wait for it to reset, or switch provider.
- **Not signed in**: sign in to the Claude Code or Codex tool again, then re-check Setup.
- **No PDF produced**: make sure LaTeX shows as installed; open the run log for the compile error.
- **Updates**: the app checks GitHub Releases and offers new versions automatically.

## 7. Important

The output is a draft. Check every claim, number and citation yourself before submitting, and follow your venue's policy on AI-assisted writing.
