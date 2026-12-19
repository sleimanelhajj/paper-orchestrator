<div align="center">

<img src="build/icon.png" width="110" alt="Paper Orchestrator icon" />

# Paper Orchestrator

**Turn your research notes and experiment logs into a LaTeX paper, using your own Claude or ChatGPT plan.**

### [⬇ Download for Windows](https://github.com/sleimanelhajj/paper-orchestrator/releases/latest)

Run the installer, get a desktop shortcut, and updates arrive automatically.

</div>

---

## What it does

Paper Orchestrator is a Windows desktop app built on [PaperOrchestra](https://github.com/google-research/paper-orchestra) (Google's multi-agent paper-writing pipeline). You give it a short idea file and an experimental log; a team of AI agents drafts an outline, searches the literature, makes plots, writes each section, refines the draft with reviewer-style feedback, and compiles a PDF.

## Your own account, no API keys

The app does not use API keys and has no server. It runs the **official command-line tools already on your machine**:

- **Claude**: the Claude Code CLI, signed in with your Claude plan.
- **ChatGPT**: the OpenAI Codex CLI, signed in with "Sign in with ChatGPT".

Pick a provider per run (and a default in Settings). Everything counts against **your own plan's usage**. A full paper makes many model calls, so heavy runs can hit your plan's usage limits; if that happens, wait for the limit to reset or switch provider.

## First-run setup

The app has a Setup screen that checks each requirement and guides you:

1. **Claude Code** and/or **Codex**: install and sign in (the app shows the exact steps and checks your login).
2. **LaTeX**: click the one-click install of [tectonic](https://tectonic-typesetting.github.io/), a small LaTeX engine.
3. **Python + matplotlib** (optional): only needed for auto-generated plots.

## Preparing a materials folder

Make a folder containing:

| File | Required | What goes in it |
|---|---|---|
| `idea.md` | yes | The problem, hypothesis, method, contributions |
| `experimental_log.md` | yes | Setup, results (tables with numbers), ablations, observations |
| `figures/` | no | Any existing figures you want used |

See [`examples/sample-materials`](examples/sample-materials) for a ready-made fictional example.

## The pipeline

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

36 built-in templates, each with the venue's own section order, required statements, length limits and a `guidelines.md` the agents follow (facts checked against official pages on 2026-12-19; anything unconfirmed is marked in the file):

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
