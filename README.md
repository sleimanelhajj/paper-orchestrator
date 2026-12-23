<div align="center">

<img src="build/icon.png" width="110" alt="Paper Orchestrator icon" />

# Paper Orchestrator

**Explore the literature from a question or turn your own experiments into a LaTeX paper with Claude or ChatGPT.**

### [⬇ Download for Windows](https://github.com/sleimanelhajj/paper-orchestrator/releases/latest)

Run the installer, get a desktop shortcut, and updates arrive automatically.

</div>

---

## What it does

### Research workspace in 0.9

| Section | Tools |
| --- | --- |
| Home | Dashboard and Runs |
| Library | Saved papers, Notebook & reader, and References with Zotero-compatible imports and exports |
| Literature review | Search & synthesis, Evidence matrix and Gap finder |
| Research assistant | Research Copilot and Ask papers |
| Write paper | New paper, Thesis, Manuscript and Skills |
| Review paper | Independent reviews of a draft’s originality, methods and evidence |

Setup, Settings and Help Center stay at the bottom of the sidebar.

**Review my draft** runs three separate AI reviews of novelty, methods and evidence. Inspect the highlighted text, source comparisons and search coverage. Review the proposed public queries before submitting. The panel can identify possible overlap, but it cannot certify novelty.

On the first launch after upgrading, the library indexes your earlier runs. Your original run folders stay in place. Allow disk space for local copies of the papers.

The dashboard shows the current project's library and activity. Use the project menu to switch or edit projects and the plus button to create one. Collapse the sidebar with **Ctrl + backslash**. Press **Ctrl + K** to find papers or tools. The library supports 6, 12 or 24 papers per page, filters, imports and recovery of missing copies.

Select papers to chat, compare evidence or explore gaps. In **Evidence matrix** or **Gap finder**, use **Link folders** to include PDFs and their subfolders. These tools share folder links within each project. Check quotations and surrounding text before relying on an interpretation. See the [user guide](docs/USER_GUIDE.md).

In **Write paper → Manuscript**, enter a research question and choose **Plan with AI**. Review the outline and choose **Use outline**. You can draft from project papers, improve existing prose or check individual chapters. Compare suggestions before applying them. For feedback across chapters, open **Thesis → Check thesis with AI**.

Paper Orchestrator is a Windows desktop app built on [PaperOrchestra](https://github.com/google-research/paper-orchestra) (Google's multi-agent paper-writing pipeline). You can supply an idea file and experimental log or ask the planner to draft both from your research folder. A team of AI agents drafts an outline, searches the literature, makes plots, writes each section, refines the draft with reviewer-style feedback, and compiles a PDF.

**Welcome** explains both workflows. The **Help Center** includes searchable offline guides and optional AI answers through your selected provider. See the [user guide](docs/USER_GUIDE.md).

Two built-in writing skills are enabled by default. [Thesis Writing](https://github.com/santifs/thesis-writing-skill) guides structure and [Academic Humanizer](https://github.com/AIScientists-Dev/academic-humanizer) guides final wording. These are compact adaptations for the existing AI calls. Use **Skills** to change defaults or import your own. See [skill notices](resources/skill-notices.txt).

## Standalone literature review

Under **Literature review → Search & synthesis**, choose **Standalone review**, **Paper section** or **Thesis chapter**. Enter your question, priorities and exclusions in one prompt. Optionally paste or browse to a context folder. Choose dates and a maximum of 10, 20 or 40 sources. **Search sources** offers 20 options across 17 search services, including separate Europe PMC filters for bioRxiv, medRxiv and other preprints. All start enabled. **Thorough review** uses additional searches. Include OpenAlex to check the last six months and follow references and citations. Clear the option for a quicker review. Prompts have no app-imposed character limit. Provider context limits still apply. You can run it without a materials folder, Python or LaTeX.

Every format uses a supervised team. Three search agents independently plan queries for core studies, comparisons and contrary evidence when web search is needed. After screening and reading, three specialists analyze findings, methods and gaps in parallel. The supervisor reconciles their source-backed observations. A writer drafts the review, a separate critic checks it against the original passages and the supervisor can remove unsupported paragraphs before citation numbers are assigned.

Follow **Review team** in the active run or open `review-team.json` in the completed run folder. Agents use separate requests with the selected AI provider and can share a model. Settings controls the parallel call limit. The extra checks use more of your plan. **Use local PDFs only** skips web discovery. The AI provider still receives text from your selections.

In **PDF folders**, paste one path per line or select multiple folders, including subfolders. You can include PDFs from this project’s Library or all projects. **Use local PDFs only** skips public searches. Selected papers still go to the AI provider. Context folders provide background and cannot be cited.

Open `review.html` to inspect the quotes behind a paragraph and follow numbered references. A quotation must match the named source. Check the interpretation, figures and missing metadata before submission. Paper sections and thesis chapters include an editable `review.tex` file. All formats include `review.docx`, `review.md` and `references.bib` for cited works. `sources.json` and `search.json` document the selected records and searches.

## Papers and evidence

**Download and analyze open papers** is on by default for both workflows. The researcher checks indexed links, publisher metadata and public repositories for selected articles. Reviews can **Require full text for every source**. Otherwise, papers without accessible full text can still contribute abstracts. Restrict web discovery with **Only open-access web results**. A record marked open may lack a readable PDF. **Add PDFs** includes your own papers independently of web filters. Attach only material you can share with your AI provider.

Find title-named copies in **Library** or the run’s `papers` folder. Each source has a **Full text**, **Partial text** or **Abstract only** label in `evidence.txt`. Full text means extracted text from every page or the complete repository text was sent for analysis. The reader handles PDFs up to 75 MB and processes up to 100 pages or 220,000 characters per article. Figures and scans may require manual reading. PDF analysis uses additional model calls.

Use **Ask AI** at the bottom right for help on any screen. It sends the screen name, the built-in guides, your question and recent help messages to your selected provider. Research files stay out of help requests.

## Your own account

The AI providers use your subscription. You can optionally add a Semantic Scholar key for literature searches. The app runs the official command-line tools installed on your machine.

- **Claude**: the Claude Code CLI, signed in with your Claude plan.
- **ChatGPT**: the OpenAI Codex CLI, signed in with "Sign in with ChatGPT".

Pick a provider per run (and a default in Settings). Everything counts against **your own plan's usage**. A full paper makes many model calls, so heavy runs can hit your plan's usage limits; if that happens, wait for the limit to reset or switch provider.

## First-run setup

In **Setup**, choose **Install Codex** for ChatGPT or **Install Claude Code** for Claude. Sign in to one account to start research.

For full papers, install [Tectonic](https://tectonic-typesetting.github.io/) with built-in BibTeX, or choose MiKTeX for templates that require pdfLaTeX. Setup can also install Python and matplotlib for optional plots. See the [user guide](docs/USER_GUIDE.md#2-first-run-setup) for details.

For a Lebanese American University master’s thesis, open **Write paper → Thesis**. Link a fresh [LAU Word template](https://libraries.lau.edu.lb/research-support/research-basics/thesis-support.php), select a completed review or create an outline, and write in Manuscript. **Export LAU Word** fills a new copy using the original chapter styles and numbering. Refresh the table of contents in Word and verify forms, references and layout.

## Preparing a materials folder for a full paper

Select **Let the agent draft my idea and experimental log** to use folder excerpts. Generated files go in `raw_materials` in the run folder. Verify measurements and missing information. For manual setup, supply your own files as follows.

Make a folder containing:

| File | Required | What goes in it |
|---|---|---|
| `idea.md` | yes | The problem, hypothesis, method, contributions |
| `experimental_log.md` | yes | Setup, results (tables with numbers), ablations, observations |
| `figures/` | no | Any existing figures you want used |

See [`examples/sample-materials`](examples/sample-materials) for a ready-made fictional example.

## The full-paper pipeline

```
outline  →  literature search  ‖  plot generation  →  section writing  →  refinement  →  PDF
```

Independent steps run in parallel. Each role uses a suited model:

| Role | Does | Claude default |
|---|---|---|
| planner | outline | opus |
| critic | reviews and refinement | opus |
| writer | section writing | sonnet |
| researcher | literature search and related work | sonnet |
| plotter | plotting code | sonnet |
| fast | small parsing jobs | haiku |

All of these are configurable in Settings, for both providers.

## Venue templates

**11,722 choices across 29 fields**, including 1,991 conference entries and 9,731 journal entries. Search by title, abbreviation, topic or ISSN. Filter by type, field and format.

**Drafts** include 11,686 venue profiles with subject-specific structure, writing guidance and shared LaTeX layouts. The catalog includes bibliographic metadata from [OpenAlex](https://openalex.org/) (CC0). Field assignments are approximate. Confirm scope, deadlines, policies and formatting against the current official author instructions.

**Venue kits** include 36 templates with venue-specific section order, required statements and a `guidelines.md` file for the agents.

- **Bioinformatics conferences:** ISMB/ECCB 2027, RECOMB 2027, ACM-BCB 2027, IEEE BIBM 2026, PSB 2027, WABI 2026, MLCB 2026, MICCAI 2026
- **Bioinformatics journals:** Bioinformatics, Briefings in Bioinformatics, Nucleic Acids Research, Bioinformatics Advances, NAR Genomics and Bioinformatics, PLOS Computational Biology, BMC Bioinformatics, Genome Biology, Nature Methods, Nature Communications, IEEE/ACM TCBB, Computers in Biology and Medicine, Journal of Biomedical Informatics, Cell Systems
- **AI and machine learning conferences:** NeurIPS 2026, ICML 2027, ICLR 2027, AAAI-27, CVPR 2027, ACL 2027 / ARR, IJCAI 2027, KDD 2027 (plus CVPR 2025 and ICLR 2025 from PaperOrchestra)
- **AI and machine learning journals:** JMLR, TMLR, Nature Machine Intelligence, Patterns

Official style files (NeurIPS, ICML, ICLR, AAAI, CVPR, ACL, IJCAI, PSB, LIPIcs/WABI, JMLR, TMLR) ship unmodified with their template, with a `SOURCE.md` recording where they came from and their license. AAAI's style requires pdfLaTeX, so that template needs MiKTeX or TeX Live installed; the app checks before a run starts.

## Output folder

Choose where papers are saved in the app before each run (or set a default). Each run gets its own subfolder with the LaTeX source, references, figures and the compiled PDF.

## Installing: the SmartScreen warning

The installer is currently **not code-signed**, so Windows SmartScreen may show "Windows protected your PC". Click **More info → Run anyway**. The installer lets you choose the install folder and creates desktop and Start menu shortcuts.

## Development

```bash
npm install
npm run dev      # run the app with hot reload
npm test         # unit tests
npm run dist     # build the installer into release/ (no publishing)
```

**Releasing:** bump `version` in `package.json`, commit, then tag and push:

```bash
git tag v0.1.1
git push origin main --tags
```

GitHub Actions builds the installer and publishes it to GitHub Releases; installed apps pick it up automatically.

## Credits and license

Licensed under [Apache-2.0](LICENSE). Derived from Google's [PaperOrchestra](https://github.com/google-research/paper-orchestra) (Yiwen Song, Yale Song, Tomas Pfister, Jinsung Yoon; arXiv 2604.05018). See [NOTICE](NOTICE).

Paper Orchestrator is an independent project and is not affiliated with or endorsed by Google, Anthropic or OpenAI. AI-written drafts must be checked by you: verify every claim, number and citation before submitting.
