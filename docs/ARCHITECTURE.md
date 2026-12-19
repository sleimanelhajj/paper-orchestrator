# Paper Orchestrator: architecture

A Windows desktop app (Electron + React + TypeScript) that runs a TypeScript port of
Google's [PaperOrchestra](https://github.com/google-research/paper-orchestra) (Apache-2.0)
pipeline. It turns a research idea plus an experimental log into a LaTeX paper and PDF.

The AI runs on the user's **own** account, with no API keys:

- **Claude**: the app runs the user's installed Claude Code CLI headless (`claude -p`), which uses
  their Claude Code sign-in and plan.
- **ChatGPT**: the app runs the user's installed OpenAI Codex CLI headless (`codex exec`), which uses
  their "Sign in with ChatGPT" login and plan.

The user switches provider per run (and sets a default in Settings).

## Writing skills

The [user guide](USER_GUIDE.md) describes how to select and preview instructions.

The engine combines two built-in text adaptations with imported skills, preserving the saved switches in `skills.json`. Only Thesis Writing enters the outline prompt. During manuscript writing, revision and standalone review synthesis, uploaded guidance sits between the structure and prose skills. No separate AI calls are required. Lookup, source screening and evidence extraction do not receive writing skills.

## Multi-agent model routing

Every LLM call names a **Role** (`src/engine/types.ts`). The router maps role → model per provider
(`DEFAULT_MODELS` in `src/shared/ipc.ts`, editable in Settings):

| Role | Used by | Claude default |
|---|---|---|
| planner | outline agent | opus |
| critic | content refinement reviews, plot critique | opus |
| writer | section writing | sonnet |
| researcher | literature search planning, filtering, related work | sonnet |
| plotter | plotting code generation | sonnet |
| fast | small parsing (titles etc.) | haiku |

Independent calls inside a stage run in parallel (bounded by `settings.concurrency`), e.g. many
literature searches at once. Literature review and plotting run in parallel with each other.

## Layout

```
src/
  shared/ipc.ts              main <-> renderer contract (PaperApi, settings, events)
  engine/                    no Electron imports: plain Node, testable with vitest
    types.ts                 RunContext, LLMClient, Role, RunPaths, Logger ...
    util.ts                  fs helpers, mapLimit, stripCodeFence
    pipeline.ts              orchestrates the stages (port of paper_writer_with_plotting.py)
    prompts/common.ts        UNIVERSAL_NO_LEAKAGE_PROMPT
    llm/                     LLM router + Claude CLI + Codex CLI providers, JSON parsing
    setup/                   tool detection/installation (claude, codex, tectonic, python)
    agents/outline.ts        runOutlineAgent(ctx): Promise<void>
    agents/literature.ts     runLiteratureAgent(ctx): Promise<void>
    agents/plotting.ts       runPlottingAgent(ctx): Promise<PlotResult[]>
    agents/section-writing.ts runSectionWritingAgent(ctx): Promise<void>
    agents/refinement.ts     runRefinementAgent(ctx): Promise<string /* pdf path */>
    latex/compile.ts         compileLatex(...)
  main/                      Electron main process: window, IPC handlers, settings store, run manager
  preload/                   exposes window.api (PaperApi)
  renderer/                  React UI
resources/templates/         36 venue kits and the offline draft index
tests/                       vitest tests
```

## Additional workflows in v0.4

- `ReviewRequest` routes to `runReview` in `engine/agents/review.ts` after a shared run lock and provider check. Only the researcher role runs. It plans queries, screens dated web records, reads selected PDFs or available abstracts, validates citation IDs and exports HTML, Markdown, BibTeX and JSON. Reviews skip the paper pipeline. Old history entries without a kind are treated as papers.
- `shared/help.ts` provides the local guides and AI prompt. Explicit AI questions use the fast role in a fresh temporary folder with a separate cancellation controller.
- `main/venue-drafts.ts` combines an offline index with supplemental conference entries. The selected layout, field guidance and venue record are written into the new run’s `venue` folder. They follow the same pipeline as a kit. Eight layout variants share six LaTeX classes or style families. See [IEEEtran](https://ctan.org/pkg/ieeetran), [acmart](https://ctan.org/pkg/acmart), [elsarticle](https://ctan.org/pkg/elsarticle), [llncs](https://ctan.org/pkg/llncs) and the source notes in the ACL kit. These are working drafts without guaranteed venue compliance.
- Run `python scripts/refresh_venues.py <empty-cache-directory>` from the repository root to refresh `resources/templates/venue-index.json`. The script reads public [OpenAlex sources](https://api.openalex.org/sources) (CC0) ordered by citation count, up to 10,000 core journals and 2,500 conference records. It filters recent activity, removes duplicate identifiers and names, and uses title terms and indexed topics to estimate fields. Review the diff and update counts before release. The index ships offline.

## File contracts between stages

Same files and JSON shapes as upstream PaperOrchestra, so each agent can be ported from its Python
source independently:

- `outline.json`: written by outline agent (shape defined by upstream outline prompt).
- `literature_agent_output/{outline_v1.json, updated_template.tex, references.bib, citation_map.json}`:
  written by literature agent. The pipeline then copies them over `outline.json`,
  `latex_writeup/template.tex` and `latex_writeup/references.bib`.
- `plotting_results.json` + images under `baseDir/<image_path>`: plotting agent returns
  `PlotResult[] = { image_path: string /* relative to baseDir, e.g. "figures/fig1.png" */, caption: string }[]`.
- `latex_writeup/figures/info.json`: `[{ name, caption }]`, written by the pipeline.
- `latex_writeup/raw_draft_paper.tex`: written by section writing agent.
- refinement agent works in `content_refinement_workdir/`, returns the path of the best compiled PDF.

## Research inputs and evidence

- `engine/context.ts` selects bounded excerpts and records a manifest. `draftMaterials` writes only the two generated inputs in the new run.
- `engine/scholar.ts` retains open-access metadata from [Semantic Scholar](https://api.semanticscholar.org/api-docs/graph) and [OpenAlex](https://help.openalex.org/data/works/open-access/). `engine/pdf.ts` checks HTTPS destinations and redirect addresses and caps response sizes. The PDF worker uses [unpdf](https://github.com/unjs/unpdf) to extract text in a short-lived worker thread.
- `engine/evidence.ts` groups pages into bounded requests to the researcher, stores copies by title and writes the per-run evidence index. The review renderer and full-paper writer receive evidence notes. The Library view rebuilds its list from the indexes of known runs.
- `shared/indexes.ts` defines the source picker and validates selections for both workflows. `engine/indexes` sends keyword queries to the selected services. It rotates specialist requests, keeps credentials restricted to Semantic Scholar, and records provenance on merged papers. The three preprint options use Europe PMC publisher filters. `engine/preprint.ts` resolves [bioRxiv and medRxiv metadata](https://api.biorxiv.org/) and checks deposited identifiers before using article XML.
- `engine/agents/discovery.ts` interleaves search batches and deduplicates results. Thorough mode uses [OpenAlex date filters and citation queries](https://help.openalex.org/how-to/api-recipes/). `engine/repositories.ts` checks the article identifier and availability of the latest version in the [PMC Cloud Service](https://pmc.ncbi.nlm.nih.gov/tools/pmcaws/). Only open or author manuscript copies qualify. It can return text if a PDF is unavailable.
- The floating help assistant shares the offline guide with the Help Center. It passes the screen name and a limited conversation history to the quick model, independently of research jobs.

## Rules for agent code

- Talk to models only through `ctx.llm.complete / completeJSON` with the right Role and a `label`.
- Check `throwIfCancelled(ctx.signal)` between steps.
- Report progress with `ctx.log.stage(<stage>, 'running', '<detail>')` and `ctx.log.info`.
- Keep upstream prompts verbatim where possible (they are tuned). Put them in `src/engine/prompts/<agent>.ts`
  with the Apache-2.0 attribution comment: `// Ported from PaperOrchestra <path> (Copyright 2026 Google LLC, Apache-2.0).`
- No Gemini-specific features. PDFs given to the model are converted to text first.
