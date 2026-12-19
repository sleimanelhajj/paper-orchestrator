# Paper Orchestrator user guide

Start on **Dashboard**. Choose **Literature review** to explore a question, **Library** to work with saved papers or **New paper** to write from your own results. Collapse the sidebar to make room for your work. Expand it to see the section labels.

## Research tools in 0.8

### Build a database of resources

1. **Research inventory** covers all projects by default. Its local catalogue keeps a record for each library paper. With **Automatic indexing** on, new papers and newly readable copies are queued in the background. This sends extracted text to the selected AI provider and counts toward plan limits. Turn it off before adding material you cannot share.
2. For papers already on your laptop when you upgrade, choose **Index existing papers**. A large library may take many calls. You can choose a smaller set first. Sharing an unchanged paper between projects reuses its saved analysis.
3. Search by name or choose a type such as datasets, encoders, models, methods, metrics, software, tasks or hardware. Choose **Introduced** to see what authors contributed or **Baseline** to isolate comparators. Filter for **Shared by 2+ papers** to see common choices. Export the records with supporting passages as CSV.
4. In **Knowledge graph**, select a resource and a paper. Open the quoted page in the reader to check its context. The app checks quotations against extracted text. Tables, scans and ambiguous wording can lead to missing or misclassified entries. Check whether the source was a full paper, partial text or an abstract. Attach a readable PDF in Library to improve coverage.

### Get an independent draft review

Choose **Review my draft**. Upload a PDF, DOCX, TeX, Markdown or text file, or paste the draft. Check the extracted text and optionally add a review focus. Review the public search terms before submitting, especially for unpublished work. Turn off **Search public indexes** to restrict comparisons to project papers.

Choose a connected provider for each reviewer and select **Run reviewers**. The selected providers receive extracted draft text, your focus and comparison passages in separate calls. The three reviewers assess novelty, methods and support for claims without seeing each other’s answers. They can use the same model. The draft text and report are saved locally in this project.

Select a finding to highlight its source in the draft and read the overlap or difference. Inspect **Search record and sources** for public terms, papers compared and failed searches. Check the original sources. A limited search can miss relevant prior work. **Review history** reopens past reports and **Export Markdown** saves a copy.

### Read, screen and write

- **Notebook & reader** saves highlights and notes alongside source pages. Ask **Research Copilot** about the evidence and check the passages it cites.
- **Review manager** records screening decisions, possible duplicates and reasons for exclusion. Its PRISMA-style flow counts project records. Check study-level duplicates yourself. Optional OpenAlex searches use public keywords and run manually, daily or weekly while the app is open. Add new papers and extend a saved review in batches of up to 12 while preserving its original version.
- **References** organizes tags and collections and exchanges BibTeX or RIS files with Zotero. Repeat the export and import to transfer later changes.
- **Manuscript** saves chapter edits automatically. Review proposed changes before applying them and save versions to restore earlier work.

## 1. Install

1. Open the [latest release](https://github.com/sleimanelhajj/paper-orchestrator/releases/latest) and download `Paper-Orchestrator-Setup-<version>.exe`.
2. Double-click it. If Windows shows "Windows protected your PC", click **More info**, then **Run anyway** (the installer is not yet code-signed).
3. Choose an install folder (or keep the default) and finish. A **Paper Orchestrator** shortcut appears on your desktop and the app opens.

## 2. First-run setup

Open the **Setup** screen. Each item shows a green check when ready.

- For **Claude**, sign in to Claude Code with your Claude account.
- For **ChatGPT**, sign in to Codex using **Sign in with ChatGPT**.
- You only need **one** of these. Set up both if you want to switch.
- **LaTeX** is required for full papers. The install button downloads Tectonic. Reviews and help work without it.
- Install **Python with matplotlib** if you want the app to draw plots from your results.

### Organize your project

Select the project name in the top bar. Choose **New project** to start another collection or use the pencil button to edit **Project notes**. Keep your question, scope and key decisions together. Your provider receives these notes when you ask about papers or run an evidence analysis. Keep private material out of them.

Each project keeps its own draft inputs until the app closes. Press **Ctrl+K** to find a tool or paper within your project. Use **Ctrl+Backslash** to collapse or expand the sidebar.

1. In **Library**, choose **Import PDFs** to add up to 40 readable PDFs at a time. Papers from completed runs also appear here. The library keeps local copies of available articles separately from the original output folders.
2. Search the grid by title, author, DOI or run. Use the access filters, sort control and stars to narrow the results. At the bottom, switch pages or choose 6, 12 or 24 papers per page.
3. Click a title to inspect its abstract and available reading notes. In **Needs full text**, use **Retry download** for a web record or **Attach PDF** to supply a copy you can share. Confirm that the title and DOI match. A recovered article does not change an existing review. Run a new review to use it.
4. Select papers and choose **Add to project** to make them available in another project. The original project keeps its copies. In **Literature review** or **New paper**, use **From library** to attach saved PDFs. The reader can reuse extracted text and saved analysis for the same question, document and researcher model.

### Work with evidence

Select up to 40 papers in **Library** and choose the action that fits your question. You can change the selection inside each tool.

You can switch tabs while an analysis runs. Keep the app open. The top bar shows which tool is working. Click it to return to the original project and view progress or stop the request. One analysis runs at a time. The result appears automatically when ready. Evidence matrix also opens your latest saved comparison after restarting. Use **History** for earlier results.

| Goal | Steps |
|---|---|
| Ask a question | Choose **Ask papers**, enter a question and press **Ask papers**. Keep the same selection to continue a discussion. |
| Compare papers | Choose **Compare**, optionally narrow the focus, then select **Build matrix**. Use **Copy table** to paste the methods, datasets, findings, limitations and evidence into a spreadsheet. |
| Explore research gaps | Choose **Find gaps**, set an optional focus and press **Find gaps**. Check proposed gaps against a wider literature search before claiming novelty. |
| Inspect a citation | Open **Citation check** from the sidebar. Choose a review and click a claim to load its cited papers. Alternatively, enter your own claim and select papers. Choose **Inspect passages offline** to read locally ranked excerpts. Use **Check claim** for an AI assessment. |

**Inspect passages offline** finds passages by shared terms. Page labels refer to positions in the PDF. Abstracts and unpaginated text are labeled separately. Check the original paper to decide whether the evidence supports the argument. An exact quotation confirms the wording only.

AI analysis uses selected excerpts and may miss material on other pages. Your provider receives the question, selected excerpts and project notes. Chat can also include the last two exchanges for the same selection. Use **History** in each tool to reopen saved results. Use **Stop** to cancel an active analysis.

### Choose writing skills

**Thesis Writing** helps plan the argument and link claims to evidence. **Academic Humanizer** guides the final wording and asks the model to preserve technical details. Both are built in and enabled by default. They work within existing writing calls. Verify facts, formulas, figures and citations yourself.

Open **Skills** to preview the actual instructions, upload a Markdown or text file, a skill folder or a ZIP, and switch each skill on or off. New uploads start enabled. Switches persist across restarts. You can remove uploads. The app sends selected skill text to your AI provider and does not execute scripts from the skill.

On **New paper** or **Literature review**, click a skill name to change it for that form. A check mark means it is selected. This leaves your saved defaults unchanged.

## 3. Run a literature review

1. In **Review prompt**, write your question, scope and exclusions together. For example, “Which evaluation methods work best for small datasets? Compare studies since 2020 and exclude simulations.”
2. Optionally paste a path into **Context folder** or use **Browse**. Set a start year if needed and an inclusive cutoff month. Dates apply to web results.
3. Select up to 10, 20 or 40 sources, a provider and a save folder. Select **Start review**. No experiment files are required.
4. Follow the search plan, search results, retrieval, reading, synthesis, optional verification and report stages. **Stop run** preserves files already written.
5. In **Runs**, select **Open review**. Click a citation number to jump to its reference. A title opens the DOI or arXiv page when available, or a title search. Print from the browser to save a PDF.

Open **Paper sources → Search sources** to choose where to search. Web records need a date and either an abstract or a link to usable article text. The source count is a maximum. Verify claims against primary sources. Use a separately documented protocol for systematic reviews.

### Search depth and prompts

The app accepts long review prompts and displays the character count. Your provider still sets a context limit for the combined prompt, source material and responses. To reuse a saved question, clear the prompt and select **Use last prompt**. This loads text from your last completed review. Choose any files, dates and options again.

**Deep research** adds up to four follow-up searches for missing terms, comparisons or opposing evidence. It includes **Thorough review** and uses more of your plan. Leave room for web results in the source limit. When attachments fill the limit, the review uses the attached papers alone.

**Thorough review** is on by default. It searches more terms. When OpenAlex is selected, it checks a separate six-month window ending at your cutoff or the current date and follows references and citations of up to four selected studies with DOIs. It rechecks the draft against the supplied evidence. This can take more time and more AI calls. Clear it for a shorter search and one synthesis pass. Check `search.json` for the actual queries, coverage and failed searches.

**Require full text for every source** excludes abstracts and partial texts. The agent tries additional relevant studies when available. Check `excluded.json` and `run.log` for gaps. A full-text restriction can reduce coverage and introduce availability bias. It applies to attachments, too. **Only open-access web results** filters discovery based on what the indexes report.

### Paper sources in either workflow

Open **Search sources** in the **Paper sources** panel. Choose **Clear selection**, check the sources you want, then press **Apply**. All 20 options start enabled. The first broad query goes to every chosen source. Additional queries rotate across specialist services. Each service can return different results, time out or limit requests. The review report shows the search history. Check it for gaps.

| Coverage | Search options |
| --- | --- |
| Multidisciplinary | Semantic Scholar, OpenAlex, Crossref, DataCite, OpenAIRE and DOAJ |
| Preprints and repositories | arXiv, HAL, OpenReview, bioRxiv, medRxiv and other preprints |
| Health and education | PubMed, Europe PMC, PLOS and ERIC |
| Computing, physics and engineering | dblp, INSPIRE HEP, OSTI.GOV and NASA NTRS |

The bioRxiv, medRxiv and other preprint options are separate searches within Europe PMC. Other preprints can include Research Square and PsyArXiv. A free preprint may lack an open-access flag. Check its version and peer review status before citing. A record in several indexes can appear in more than one search. The app combines matching records before screening.

Search choices control keyword queries. When downloads are enabled the app can also look up public identifiers through OpenAlex, Europe PMC, PubMed Central, publishers and preprint servers. For a matching bioRxiv or medRxiv record it tries the versioned PDF, then checks the DOI in the public article XML before saving text. Unpaginated article text has no PDF page numbers.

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
| `claims.json` | Inspect review paragraphs and their source numbers |

### Track, pause or stop a run

Use **Runs** to reopen the active paper or review. **Pause** holds upcoming work at a checkpoint. Operations already underway can finish. Choose **Resume** to continue. **Stop run** ends the run and preserves files already written.

Retrieval and reading can overlap. The estimate covers those two steps for the currently queued sources and changes as replacement papers are added. The downloader limits simultaneous requests per host, gives each paper up to a minute for retrieval, and temporarily skips sites that repeatedly fail. The AI can take longer to read large papers. Choose **Continue with collected papers** once a source is ready to stop outstanding downloads, complete readings already in the queue and start synthesis with eligible evidence. A required full-text filter stays in force.

For reviews started with 0.6.2 or later, choose **Runs → Resume review** after a stop, interruption or restart. Resume uses the original project, folder, provider and filters with the current model settings. Keep the app profile and run folder intact. Until completion the profile contains recovery data including the prompt, local paths, context excerpts, selections, extracted text and drafts. Unfinished work such as a search interrupted before selection or an in-flight AI call can repeat. Full paper runs still require the app to stay open.

## 4. Write a full paper

### Prepare your materials

Select a research folder and check **Let the agent draft my idea and experimental log** to prepare both inputs from that folder. The planner saves `idea.md` and `experimental_log.md` in the new run’s `raw_materials` folder and proceeds to the outline. It is instructed to flag missing results. Compare both drafts with your original records.

For manual control, leave the checkbox off and create a folder containing these files.

- In `idea.md`, describe the problem, hypothesis, method and proposed contributions.
- In `experimental_log.md`, include your setup, real measurements, ablations and observations.
- Put any existing figures in `figures/`.

The more concrete your numbers and method details, the better the paper. Use `examples/sample-materials` as a template.

### Start writing

1. Choose your **materials folder**.
2. Choose the **output folder** where papers should be saved.
3. Pick a provider and open **Venue template**. Search by name, acronym, subject or ISSN. Filter by conference or journal, field, and format. **Venue kits** include specific instructions. **Drafts** use shared layouts and field-based sections. Check the latest official author instructions in both cases. AAAI-27 needs pdfLaTeX through MiKTeX or TeX Live.
4. Press **Start writing**. Watch the outline, literature search, plots, writing and revision stages.
5. When done, open the output folder to find the PDF and the LaTeX source.

A run can take a while and makes many model calls, which count against your plan.

## 5. Choosing models

ChatGPT is the default on new installs and when upgrading from 0.5. If only one account is connected, the app selects it and disables unavailable options. Open **Setup** to sign in and recheck. You can save another default in **Settings** or switch providers before submitting a request. An active request stays with the provider you chose.

In **Settings**, choose a model for each role. The Claude defaults use Opus for planning and critique, Sonnet for writing, research and plotting, and Haiku for small tasks. The paper analysis tools use the Researcher model.

## 6. Get help

Open **Help Center** to search the offline guides. For step-by-step assistance on the current screen, select **Ask AI** in the lower-right corner. Choose your provider, enter a question and press **Send**. Press **Stop** to cancel an answer or **Clear chat** to reset the conversation. Your provider receives the guide, screen name, current question and up to three prior exchanges. Paper files and logs are excluded. Leave out private information.

### Troubleshooting

- If you reach a **usage limit**, wait for it to reset or switch provider.
- If you see **Not signed in**, sign in to Claude Code or Codex again, then recheck Setup.
- If a paper produces **no PDF**, check the LaTeX installation and inspect the run log for compilation errors.
- Stable releases check GitHub Releases for updates.

## 7. Important

The output is a draft. Check every claim, number and citation yourself before submitting, and follow your venue's policy on AI-assisted writing.
