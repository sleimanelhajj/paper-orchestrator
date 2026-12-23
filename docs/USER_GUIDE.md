# Paper Orchestrator user guide

Use the sidebar to choose a section and the tabs across the top to switch tools. Setup, Settings and Help Center are at the bottom of the sidebar.

| Section | Tools |
| --- | --- |
| Home | Dashboard and Runs |
| Library | Saved papers, Notebook & reader, and References with Zotero-compatible imports and exports |
| Literature review | Search & synthesis, Evidence matrix and Gap finder |
| Research assistant | Research Copilot and Ask papers |
| Write paper | New paper, Thesis, Manuscript and Skills |
| Review paper | Independent reviews of a draft’s originality, methods and evidence |

## Research tools in 0.9

### Get an independent draft review

Choose **Review paper**. Upload a PDF, DOCX, TeX, Markdown or text file, or paste the draft. Check the extracted text and optionally add a review focus. Review the public search terms before submitting, especially for unpublished work. Turn off **Search public indexes** to restrict comparisons to project papers.

Choose a connected provider for each reviewer and select **Run reviewers**. The selected providers receive extracted draft text, your focus and comparison passages in separate calls. The three reviewers assess novelty, methods and support for claims without seeing each other’s answers. They can use the same model. The draft text and report are saved locally in this project.

Select a finding to highlight its source in the draft and read the overlap or difference. Inspect **Search record and sources** for public terms, papers compared and failed searches. Check the original sources. A limited search can miss relevant prior work. **Review history** reopens past reports and **Export Markdown** saves a copy.

### Read and write

- **Notebook & reader** saves highlights and notes alongside source pages. Ask **Research Copilot** about the evidence and check the passages it cites.
- **References** organizes tags and collections and exchanges BibTeX or RIS files with Zotero. Repeat the export and import to transfer later changes.
- **Manuscript** saves chapter edits automatically. Review proposed changes before applying them and save versions to restore earlier work.

## 1. Install

1. Open the [latest release](https://github.com/sleimanelhajj/paper-orchestrator/releases/latest) and download `Paper-Orchestrator-Setup-<version>.exe`.
2. Double-click it. If Windows shows "Windows protected your PC", click **More info**, then **Run anyway** (the installer is not yet code-signed).
3. Choose an install folder (or keep the default) and finish. A **Paper Orchestrator** shortcut appears on your desktop and the app opens.

## 2. First-run setup

Open **Setup**. Install only the tools you need. Setup checks each installation and marks working tools **Ready**.

- Choose **Install Codex** for ChatGPT or **Install Claude Code** for Claude. Select **Sign in** and follow the prompts in the terminal. Return to Setup and use **Check again** if needed. One connected account is enough for research.
- Full papers require LaTeX. Choose **Install Tectonic** for built-in BibTeX. For templates such as AAAI that require pdfLaTeX, choose **Install MiKTeX** for pdfLaTeX and standalone BibTeX. Reviews work without either compiler.
- For plots, choose **Install Python + matplotlib** or **Install matplotlib** if Python is already present. Setup installs missing plotting packages in an environment reserved for this app.

Windows Package Manager installs Codex, Claude Code, MiKTeX and missing Python. Selecting Install accepts the package and source terms. Approve any Windows prompts and keep the app open during installation. If Windows Package Manager is unavailable, use **Get App Installer** to install or update it in Microsoft Store. Then return to Setup and select **Retry**. Review the installation log for details.

### Write and revise in Manuscript

1. Open **Write paper → Manuscript**. In an empty manuscript, choose **Thesis** or **Research paper**, enter a question and select **Plan with AI**. Your provider receives the question and project notes. Review the proposed headings, edit them and select **Use outline**. The chapter plans guide drafting and stay out of exports. You can also use a standard outline, begin with a blank chapter or reuse a saved review.
2. Select a chapter. **Draft with papers** uses paper excerpts, project and notebook notes, your instructions and chapter text. A linked review can provide extra context. The resulting draft uses new source numbers based on the selected quotations. Inspect **Source passages** before applying it. If you have no papers, import them in Library or paste your own draft in the editor.
3. For a wording pass, choose **Improve writing**. It sends your chapter and optional instructions to your provider. Review technical details and the meaning of each claim. Select **Compare**, then **Apply draft** or **Keep current**. Draft edits save automatically. **Save version** and **Versions** keep up to 30 earlier drafts per chapter.
4. Choose **Check chapter** to review a single chapter. For the whole thesis, use **Write paper → Thesis → Check thesis with AI**. This checks saved chapters in the current project. Edits made directly in Word are outside this check. Your provider receives the title, chapter text and selected linked passages. Longer texts may be sampled. Check the coverage note. The latest thesis report is saved locally.
5. Choose **Open in Manuscript** on a finding. The app opens the chapter, selects a matching quotation when available and fills in the editing instructions. Make your own changes or request an AI proposal. Recheck after editing. Review advice against the original sources and your supervisor’s requirements.

### Prepare an LAU master’s thesis

1. Select your project and open **Write paper → Thesis**. **Get Word template** opens the [LAU Libraries Word download](https://libraries.lau.edu.lb/files/Thesis%20Template.docx) in your browser. If the download changes, visit [LAU Thesis Support](https://libraries.lau.edu.lb/research-support/research-basics/thesis-support.php).
2. Choose **Link Word file** and select the downloaded .docx with the sample chapters still in place. Only the local path is linked. Choose a thesis title and expand **Title page, abstract and optional pages** to add details. You can finish missing fields later in Word.
3. Use **Create outline** to begin six editable chapters, or use **Saved literature review** to choose an existing review by name. Select **Use review in thesis** to insert its text, headings and linked passages into Manuscript. The app adds cited papers to this project when you reuse work across projects. The original run stays available. Replacing an existing review chapter saves its previous text in Versions.
4. For a new review, choose **Write literature review chapter**. Specify your question, debates, methods and exclusions. Pick 3, 5 or 7 sections. The AI plans themes, compares the studies, writes each section and checks its quotations. Small evidence sets may produce a shorter synthesis. Open the report to check coverage, cited passages and missing metadata. A matching quote alone cannot verify an interpretation.
5. Optionally ask for AI proposals for the empty Introduction, Discussion and Conclusion chapters. Your provider receives the thesis title, review context, project notes and source excerpts. In **Manuscript**, choose each chapter marked **Draft ready**, compare and apply only the changes you want. Supply your methods and results. You can also include the saved review when drafting another chapter. Save important work before closing the app.
6. Type `## Heading` for a main section and `### Heading` for a subsection. Keep each citation number with its supporting passage. **Export LAU Word** creates a new file from the linked template using the saved chapters, with one numbered bibliography across the document. Give each export a new file name. The file is a snapshot. Later edits in Word stay in that copy.
7. In Word, accept the field update or click the table of contents and choose **Update Table → Update entire table**. Check the forms, signatures, references, figures and final PDF against the [formatting guide](https://libraries.lau.edu.lb/images/Thesis_Formatting_Guidelines.pdf) and [master’s guidelines](https://libraries.lau.edu.lb/files/LAU_Master_Thesis_Guidelines.pdf). You remain responsible for submission.

### Rename saved work

Choose a title with a pencil to edit it. Press Enter or click elsewhere to save. Press Esc to cancel. You can rename projects, runs, library cards, saved analyses, draft reviews and the thesis itself. Renaming a run preserves its prompt and folder. Library titles are labels for browsing. Citations keep the original published titles.

### Organize your project

Select the project name in the top bar. Choose **New project** to start another collection or use the pencil button to edit **Project notes**. Keep your question, scope and key decisions together. Your provider receives these notes when you ask about papers or run an evidence analysis. Keep private material out of them.

Each project keeps its own draft inputs until the app closes. Press **Ctrl+K** to find a tool or paper within your project. Use **Ctrl+Backslash** to collapse or expand the sidebar.

1. In **Library**, choose **Import PDFs** to add up to 40 readable PDFs at a time. Papers from completed runs also appear here. The library keeps local copies of available articles separately from the original output folders.
2. Search the grid by title, author, DOI or run. Use the access filters, sort control and stars to narrow the results. At the bottom, switch pages or choose 6, 12 or 24 papers per page.
3. Open **Paper details** using the arrow on a card to inspect its abstract and available reading notes. In **Needs full text**, use **Retry download** for a web record or **Attach PDF** to supply a copy you can share. Confirm that the title and DOI match. A recovered article does not change an existing review. Run a new review to use it.
4. Select papers and choose **Add to project** to make them available in another project. The original project keeps its copies. In **Literature review** or **New paper**, use **From library** to attach saved PDFs. The reader can reuse extracted text and saved analysis for the same question, document and researcher model.

### Work with evidence

In **Literature review → Evidence matrix** or **Gap finder**, use **Select papers from review** to choose the readable papers from a previous review in the current project. Adjust the selection before starting the analysis.

Select up to 40 papers in **Library** and choose the action that fits your question. You can change the selection inside each tool.

You can switch tabs while an analysis runs. Keep the app open. The top bar shows which tool is working. Click it to return to the original project and view progress or stop the request. One analysis runs at a time. The result appears automatically when ready. Evidence matrix also opens your latest saved comparison after restarting. Use **History** for earlier results.

| Goal | Steps |
|---|---|
| Ask a question | Choose **Ask papers**, enter a question and press **Ask papers**. Keep the same selection to continue a discussion. |
| Compare papers | Choose **Compare**, optionally narrow the focus, then select **Build matrix**. Use **Copy table** to paste the methods, datasets, findings, limitations and evidence into a spreadsheet. |
| Explore research gaps | Choose **Find gaps**, set an optional focus and press **Find gaps**. Compare the existing evidence, uncertainty, proposed question and test. Disagreements require quotes from two different papers. Check the wider literature before claiming novelty. |
| Link local paper folders | In **Evidence matrix** or **Gap finder**, use **Link folders** or **Paste paths**. Link one or more folders with one full path per line. Both tools share the links for this project. Subfolders are included and duplicate files share a Library copy. Check any skipped files and the selected papers before starting. Use the selection buttons to analyze groups of up to 40. **Rescan** updates the link. **Unlink** leaves original files and Library copies intact. |

**Inspect passages offline** finds passages by shared terms. Page labels refer to positions in the PDF. Abstracts and unpaginated text are labeled separately. Check the original paper to decide whether the evidence supports the argument. An exact quotation confirms the wording only.

AI analysis uses selected excerpts and may miss material on other pages. Your provider receives the question, selected excerpts and project notes. Chat can also include the last two exchanges for the same selection. Use **History** in each tool to reopen saved results. Use **Stop** to cancel an active analysis.

### Choose writing skills

**Thesis Writing** helps plan the argument and link claims to evidence. **Academic Humanizer** guides the final wording and asks the model to preserve technical details. Both are built in and enabled by default. They work within existing writing calls. Verify facts, formulas, figures and citations yourself.

Open **Skills** to preview the actual instructions, upload a Markdown or text file, a skill folder or a ZIP, and switch each skill on or off. New uploads start enabled. Switches persist across restarts. You can remove uploads. The app sends selected skill text to your AI provider and does not execute scripts from the skill.

On **New paper** or **Literature review**, click a skill name to change it for that form. A check mark means it is selected. This leaves your saved defaults unchanged.

## 3. Run a literature review

Open **Literature review → Search & synthesis**. Under **Write as**, select **Standalone review** for a focused answer, **Paper section** for related work, or **Thesis chapter** for an extended thematic chapter. Every format includes an independent critic and supervisor. A prompt such as “Write the literature review for my thesis on public transit reliability” suggests the chapter format. A manual selection takes precedence.

1. In **Review prompt**, write your question, scope and exclusions together. For example, “Which evaluation methods work best for small datasets? Compare studies since 2020 and exclude simulations.”
2. Optionally paste a path into **Context folder** or use **Browse**. Set a start year if needed and an inclusive cutoff month. Dates apply to web results.
3. Choose your sources below. Set a maximum of 10, 20 or 40 papers, a provider and a save folder. Select **Start review**. No experiment files are required.
4. Follow the search plan, search results, retrieval, reading, synthesis, citation checks and report stages. **Stop run** preserves files already written.
5. In **Home → Runs**, select **Open review**. Expand **Source passages** below a paragraph to inspect the quotes and links. Click a citation number to jump to its reference. A title opens the DOI or arXiv page when available, or a title search. Print from the browser to save a PDF.

Open **Paper sources → Search sources** to choose where to search. Web records need a date and either an abstract or a link to usable article text. The source count is a maximum. Verify claims against primary sources. Use a separately documented protocol for systematic reviews.

### Use local papers and the Library

- Under **Paper sources → PDF folders**, paste full paths on separate lines or choose **Add folders**. There is no folder-count limit. The app scans subfolders, skips symbolic links and screens readable PDFs locally. Scanning many files can take time.
- Set **Find relevant Library PDFs** to **This project** or **All projects** to include saved PDFs automatically. The default is **Off**. You can also choose **From library** or **Add PDFs** to prioritize individual files.
- Choose **Use local PDFs only** to skip public searches. Your AI provider still receives selected papers and any background you supply. Only choose files you can share.
- In a mixed review, individual attachments take priority. Automatic matches can fill up to half the remaining places, rounded up. If individual attachments fill the limit, web search stops. If they exceed the limit, the app ranks the local candidates against your prompt.

Each paragraph needs a matching quote for every reference. The report labels abstracts, article text and page numbers. A matching quote cannot establish whether a conclusion follows from the source. Read the surrounding text and check missing metadata, especially on local PDFs. Selected papers outside the draft appear in **Additional reading** in the report.

### Search depth and prompts

The app accepts long review prompts and displays the character count. Your provider still sets a context limit for the combined prompt, source material and responses. To reuse a saved question, clear the prompt and select **Use last prompt**. This loads text from your last completed review. Choose any files, dates and options again.

**Deep research** adds up to four follow-up searches for missing terms, comparisons or opposing evidence. It includes **Thorough review** and uses more of your plan. Leave room for web results in the source limit. When attachments fill the limit, the review uses the attached papers alone.

**Thorough review** is on by default. It searches more terms. When OpenAlex is selected, it checks a separate six-month window ending at your cutoff or the current date and follows references and citations of up to four selected studies with DOIs. Clear it for a shorter search. The critic and supervisor still check the draft. Check `search.json` for the actual queries, coverage and failed searches.

### Follow the review team

1. The supervisor sets a research brief. For web discovery, three agents independently propose search terms for core studies, comparisons and counterevidence. The app combines the searches, removes duplicates and screens results. **Use local PDFs only** skips this search.
2. Paper readers extract evidence. The methods, evidence and gap analysts each receive the brief and selected original passages. They work independently. The app matches each observation to quotations in the cited papers before passing it on.
3. The supervisor reconciles the reports, assigns the writer a direction and gives the critic separate checks. The critic reviews the draft against the source passages. The supervisor can drop unsupported paragraphs. The app matches quotations again and numbers references in order of first use.
4. Open **Home → Runs** and select **Show details** in **Review team** to follow a live run. **Fallback** indicates a missing or unusable contribution. Check the review for gaps. After completion, choose **Open team log** or open `review-team.json` in the run folder.

All agents use the AI provider you selected. They can share a model and use separate requests. The parallel call limit in Settings controls how many can run at once. A limit of one runs them in sequence. The team uses more of your AI plan. Check every claim against the papers before including the chapter in your thesis.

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
- Use **Add PDFs** for individual papers (up to 20 in **New paper**), including papers obtained through your institution that you can share with your AI provider. They count toward the review limit. They are included independently of web dates and access filters. Verify their title, authors and other citation details. Provide searchable copies of scanned or password-protected documents.
- In **Library**, search for a paper or run title. Choose **Open PDF** or **Open text**. Copies are stored under `papers` in the run folder. The filename uses the title, with Windows-incompatible characters removed and long names shortened to fit the path. Duplicate names get a number. Attached papers use the PDF title or original filename.
- Check `evidence.txt` for reading notes and coverage next to each citation key. **Full text** means the researcher received extracted text from every page or the complete repository text. **Partial text** means some pages had no text or the reader reached its 100-page or 220,000-character limit. **Abstract only** means only the abstract and metadata were used. Each PDF can be up to 75 MB. Verify visual content separately, including figures, scans and image-based tables.

### Folder context

Use **Context folder** for background. To cite a PDF in a review, use **Paper sources**. The review and automatic materials options read excerpts from up to 30 files, 48,000 characters total, including subfolders. Supported formats include Markdown, plain text, CSV, TSV, JSON, YAML, RST, TeX, logs, DOCX and text-based PDFs. Check `context.json` for filenames and excerpt sizes. Only select folders whose contents you can share with your provider. Keep credentials and sensitive material out of the folder. Search terms derived from the project go to academic search services.

| Review file | Use |
|---|---|
| `review.html` | Read or print the linked report |
| `review.docx`, `review.md` | Edit the draft and references in Word or Markdown |
| `review.tex` | Include the paper section or thesis chapter in a LaTeX project using the supplied BibTeX keys |
| `references.bib` | Import the works cited in the draft |
| `sources.json` | Match source numbers to citation keys and records |
| `search.json` | Inspect queries, filters and the screened candidates |
| `claims.json` | Inspect review paragraphs and their source numbers |
| `review-team.json` | Check assignments, fallbacks, cited source counts and omissions |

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
