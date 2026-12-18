/**
 * Plotting agent. Port of PaperOrchestra methods/agents/plotting_agent.py and the relevant parts of
 * utils/paper_banana_utils.py (Copyright 2026 Google LLC, Apache-2.0).
 *
 * Upstream: plan each figure from outline.json's plotting_plan, then retrieve few-shot examples ->
 * plan description -> stylist -> render (matplotlib code for plots, an image model for diagrams) ->
 * critic loop -> caption.
 *
 * Here there is no image model: every figure (plots and diagrams) is rendered by model-written
 * matplotlib code. Few-shot retrieval is dropped (the PaperBanana dataset is not shipped).
 */
import { promises as fs } from 'fs'
import path from 'path'
import type { RunContext } from '../types'
import { CancelledError, throwIfCancelled } from '../types'
import { mapLimit, pathExists, readJSON, readTextIfExists, writeJSON } from '../util'
import { runPython } from '../python'
import {
  DIAGRAM_CRITIC_SYSTEM_PROMPT,
  DIAGRAM_PLANNER_SYSTEM_PROMPT,
  DIAGRAM_STYLIST_SYSTEM_PROMPT,
  DIAGRAM_VISUALIZER_SYSTEM_PROMPT,
  PLOT_CRITIC_SYSTEM_PROMPT,
  PLOT_PLANNER_SYSTEM_PROMPT,
  PLOT_STYLIST_SYSTEM_PROMPT,
  PLOT_VISUALIZER_SYSTEM_PROMPT,
  buildCaptionPrompt,
  buildCodePrompt,
  buildCriticPrompt,
  buildFixPrompt,
  buildPlannerPrompt,
  buildStylistPrompt
} from '../prompts/plotting'

export interface PlotResult {
  /** Relative to ctx.paths.baseDir, e.g. "figures/plot_1.png". */
  image_path: string
  caption: string
}

interface FigurePlan {
  figure_id?: string
  title?: string
  plot_type?: string
  data_source?: string
  objective?: string
  aspect_ratio?: string
}

interface CriticOutput {
  critic_suggestions?: string
  revised_description?: string
}

const MAX_FIX_ATTEMPTS = 2
const DATA_EXT = /\.(csv|tsv|json|jsonl|txt|md|xlsx?|npy|npz|parquet)$/i
const PREVIEW_EXT = /\.(csv|tsv|json|jsonl|txt|md)$/i
const PREVIEW_CHARS = 1500
const MAX_PREVIEW_BYTES = 500_000

// ---- raw materials ---------------------------------------------------------------------------

async function listDataFiles(root: string): Promise<string[]> {
  const out: string[] = []
  async function walk(dir: string, depth: number): Promise<void> {
    let entries: import('fs').Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (depth < 2) await walk(full, depth + 1)
      } else if (DATA_EXT.test(e.name)) {
        out.push(full)
      }
    }
  }
  await walk(root, 0)
  return out.sort()
}

/** Experimental log / idea (by the plan's data_source) plus a listing and previews of data files. */
async function gatherRawContent(ctx: RunContext, plan: FigurePlan): Promise<string> {
  const { paths } = ctx
  const source = (plan.data_source ?? '').toLowerCase()
  const wantIdea = source.includes('idea') || source.includes('both')
  const wantLog = source.includes('experiment') || source.includes('both')
  const useAll = !wantIdea && !wantLog

  let raw = ''
  const add = async (label: string, file: string): Promise<void> => {
    const text = await readTextIfExists(file)
    if (text) raw += `\n--- ${label} ---\n${text}\n`
  }
  if (wantIdea || useAll) await add(path.basename(paths.ideaFile), paths.ideaFile)
  if (wantLog || useAll) await add(path.basename(paths.experimentalLogFile), paths.experimentalLogFile)

  const mainFiles = new Set([path.resolve(paths.ideaFile), path.resolve(paths.experimentalLogFile)])
  const files = (await listDataFiles(paths.rawMaterialsDir)).filter((f) => !mainFiles.has(path.resolve(f)))
  if (files.length) {
    raw += '\n--- Data files available in the raw materials (paths are relative to the working directory) ---\n'
    for (const f of files) {
      const rel = path.relative(paths.baseDir, f).split(path.sep).join('/')
      raw += `- ${rel}\n`
    }
    for (const f of files) {
      if (!PREVIEW_EXT.test(f)) continue
      try {
        const stat = await fs.stat(f)
        if (stat.size > MAX_PREVIEW_BYTES) continue
        const text = await fs.readFile(f, 'utf8')
        const rel = path.relative(paths.baseDir, f).split(path.sep).join('/')
        raw += `\n--- Preview of ${rel} ---\n${text.slice(0, PREVIEW_CHARS)}${text.length > PREVIEW_CHARS ? '\n... (truncated)' : ''}\n`
      } catch {
        /* unreadable: skip */
      }
    }
  }
  return raw
}

// ---- helpers ---------------------------------------------------------------------------------

function extractCode(text: string): string {
  const py = text.match(/```python\s*\n([\s\S]*?)```/i)
  if (py) return py[1].trim()
  const any = text.match(/```[a-zA-Z]*\s*\n([\s\S]*?)```/)
  if (any) return any[1].trim()
  return text.trim()
}

function parseAspect(aspect: string | undefined): { label: string; figsize: [number, number] } {
  const m = (aspect ?? '').match(/^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*$/)
  const w = m ? parseFloat(m[1]) : 16
  const h = m ? parseFloat(m[2]) : 9
  if (!(w > 0) || !(h > 0)) return { label: '16:9', figsize: [10, 5.6] }
  const ratio = Math.min(4, Math.max(0.25, w / h))
  const width = ratio >= 1 ? 10 : 10 * Math.max(ratio, 0.6)
  const height = Math.round((width / ratio) * 10) / 10
  return { label: `${w}:${h}`, figsize: [Math.round(width * 10) / 10, height] }
}

function sanitizeId(id: string): string {
  return id.trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_.-]/g, '').toLowerCase() || 'figure'
}

function stripDescriptionHeader(desc: string): string {
  return desc.replace('**Detailed Description:**', '').replace('Detailed Description:', '').trim()
}

// ---- one figure -------------------------------------------------------------------------------

interface RenderOpts {
  figsize: [number, number]
  aspectRatio: string
}

async function render(
  ctx: RunContext,
  figId: string,
  code: string,
  finalAbs: string,
  tag: string,
  renderOpts: RenderOpts
): Promise<string | null> {
  const candidate = finalAbs.replace(/\.png$/i, `.candidate.png`)
  let current = code
  for (let attempt = 0; attempt <= MAX_FIX_ATTEMPTS; attempt++) {
    throwIfCancelled(ctx.signal)
    await fs.rm(candidate, { force: true })
    const script =
      `OUTPUT_PATH = ${JSON.stringify(candidate.split(path.sep).join('/'))}\n` +
      `import matplotlib\nmatplotlib.use("Agg")\n` +
      `${current}\n` +
      `\nimport matplotlib.pyplot as _plt\nimport os as _os\n` +
      `if not _os.path.exists(OUTPUT_PATH) and _plt.get_fignums():\n` +
      `    _plt.savefig(OUTPUT_PATH, dpi=300, bbox_inches="tight")\n`
    const res = await runPython(ctx.settings.toolchain.python!, script, {
      cwd: ctx.paths.baseDir,
      signal: ctx.signal
    })
    throwIfCancelled(ctx.signal)
    const produced = res.ok && (await pathExists(candidate))
    if (produced) {
      await fs.copyFile(candidate, finalAbs)
      await fs.rm(candidate, { force: true })
      return current
    }
    const err = (res.stderr || res.stdout || 'The code ran but did not save a figure to OUTPUT_PATH.').slice(-3000)
    if (attempt === MAX_FIX_ATTEMPTS) {
      ctx.log.warn(`[${figId}] ${tag}: plot code failed after ${MAX_FIX_ATTEMPTS} fix attempts: ${err.split('\n').slice(-3).join(' | ')}`)
      return null
    }
    ctx.log.info(`[${figId}] ${tag}: code failed, asking for a fix (${attempt + 1}/${MAX_FIX_ATTEMPTS})`)
    const fixed = await ctx.llm.complete({
      role: 'plotter',
      prompt: buildFixPrompt(current, err, { outputPath: 'OUTPUT_PATH', ...renderOpts }),
      label: `plot ${figId}: fix ${attempt + 1}`
    })
    current = extractCode(fixed)
  }
  return null
}

async function processFigure(ctx: RunContext, plan: FigurePlan, index: number): Promise<(PlotResult & Record<string, unknown>) | null> {
  const figId = sanitizeId(plan.figure_id ?? `figure_${index + 1}`)
  const title = plan.title ?? ''
  const plotType = (plan.plot_type ?? '').toLowerCase()
  const task: 'plot' | 'diagram' =
    plotType === 'plot' || plotType === 'diagram' ? plotType : plotType.includes('chart') || plotType.includes('plot') ? 'plot' : 'diagram'
  const { label: aspectLabel, figsize } = parseAspect(plan.aspect_ratio)
  const renderOpts: RenderOpts = { figsize, aspectRatio: aspectLabel }
  const visualIntent = `Title: ${title}\nObjective: ${plan.objective ?? ''}`
  const rawContent = await gatherRawContent(ctx, plan)
  const rel = `figures/${figId}.png`
  const finalAbs = path.join(ctx.paths.baseDir, 'figures', `${figId}.png`)
  await fs.mkdir(path.dirname(finalAbs), { recursive: true })
  await fs.rm(finalAbs, { force: true })
  const label = (s: string): string => `plot ${figId}: ${s}`

  // 1. plan the figure content
  ctx.log.info(`[${figId}] planning figure content`)
  let desc = (
    await ctx.llm.complete({
      role: 'plotter',
      system: task === 'plot' ? PLOT_PLANNER_SYSTEM_PROMPT : DIAGRAM_PLANNER_SYSTEM_PROMPT,
      prompt: buildPlannerPrompt(task, rawContent, visualIntent),
      label: label('plan')
    })
  ).trim()
  throwIfCancelled(ctx.signal)

  // 2. stylist refinement
  ctx.log.info(`[${figId}] styling figure content`)
  desc = (
    await ctx.llm.complete({
      role: 'plotter',
      system: task === 'plot' ? PLOT_STYLIST_SYSTEM_PROMPT : DIAGRAM_STYLIST_SYSTEM_PROMPT,
      prompt: buildStylistPrompt(task, rawContent, visualIntent, desc),
      label: label('style')
    })
  ).trim()
  throwIfCancelled(ctx.signal)

  // 3. initial rendering (generate code -> run -> fix)
  const generate = async (description: string, tag: string): Promise<string | null> => {
    const text = await ctx.llm.complete({
      role: 'plotter',
      system: task === 'plot' ? PLOT_VISUALIZER_SYSTEM_PROMPT : DIAGRAM_VISUALIZER_SYSTEM_PROMPT,
      prompt: buildCodePrompt(task, description, { outputPath: 'OUTPUT_PATH', ...renderOpts }),
      label: label(tag)
    })
    return render(ctx, figId, extractCode(text), finalAbs, tag, renderOpts)
  }

  ctx.log.info(`[${figId}] rendering initial figure`)
  let hasImage = (await generate(desc, 'code')) !== null
  const criticHistory: { round: number; suggestions: string; revised_description: string }[] = []

  // 4. critic loop: the critic LOOKS at the rendered PNG
  const rounds = ctx.settings.plottingCriticRounds
  for (let round = 0; round < rounds; round++) {
    throwIfCancelled(ctx.signal)
    ctx.log.info(`[${figId}] critic round ${round + 1}/${rounds}`)
    try {
      const raw = await ctx.llm.completeJSON<CriticOutput>({
        role: 'critic',
        system: task === 'plot' ? PLOT_CRITIC_SYSTEM_PROMPT : DIAGRAM_CRITIC_SYSTEM_PROMPT,
        prompt: hasImage
          ? buildCriticPrompt(task, rawContent, visualIntent, desc)
          : buildCriticPrompt(task, rawContent, visualIntent, desc) +
            '\n[SYSTEM NOTICE] The figure image could not be generated from the current description (the code failed to run). Check the description for errors (e.g., syntax issues, missing data) and provide a simplified, robust revised version.',
        images: hasImage ? [finalAbs] : undefined,
        label: label(`critic ${round + 1}`)
      })
      const suggestions = String(raw?.critic_suggestions ?? 'No changes needed.')
      let revised = String(raw?.revised_description ?? 'No changes needed.')
      if (revised.trim() === 'No changes needed.') revised = desc
      criticHistory.push({ round, suggestions, revised_description: revised })
      if (suggestions.trim() === 'No changes needed.' && hasImage) break

      desc = revised
      const ok = (await generate(desc, `regen ${round + 1}`)) !== null
      if (ok) hasImage = true
    } catch (e) {
      if (e instanceof CancelledError || ctx.signal.aborted) throw e
      ctx.log.warn(`[${figId}] critic round ${round + 1} failed: ${(e as Error).message}`)
      break
    }
  }

  if (!hasImage) {
    ctx.log.warn(`[${figId}] dropped: no figure could be rendered`)
    return null
  }

  // 5. caption
  let caption = (
    await ctx.llm.complete({
      role: 'writer',
      prompt: buildCaptionPrompt(task, rawContent, visualIntent, desc),
      images: [finalAbs],
      label: label('caption')
    })
  ).trim()
  if (caption.startsWith('**Caption:**')) caption = caption.replace('**Caption:**', '').trim()
  else if (caption.startsWith('Caption:')) caption = caption.replace('Caption:', '').trim()

  return {
    figure_id: plan.figure_id ?? figId,
    title,
    task_name: task,
    description: stripDescriptionHeader(desc),
    caption,
    aspect_ratio: aspectLabel,
    critic_history: criticHistory,
    image_path: rel
  }
}

// ---- entry point ------------------------------------------------------------------------------

export async function runPlottingAgent(ctx: RunContext): Promise<PlotResult[]> {
  const { paths, log, settings } = ctx
  if (!settings.toolchain.python) throw new Error('Plotting needs Python with matplotlib, but no Python path is set.')

  const outline = await readJSON<{ plotting_plan?: FigurePlan[] }>(paths.outlineFile)
  const plans = Array.isArray(outline.plotting_plan) ? outline.plotting_plan : []
  await fs.mkdir(path.join(paths.baseDir, 'figures'), { recursive: true })

  if (plans.length === 0) {
    log.info('Outline has no plotting_plan: no figures to generate.')
    await writeJSON(paths.plottingResultsFile, [])
    return []
  }

  let done = 0
  log.stage('plotting', 'running', `0/${plans.length} figures`)
  const results = await mapLimit(plans, settings.concurrency, async (plan, i) => {
    throwIfCancelled(ctx.signal)
    let res: (PlotResult & Record<string, unknown>) | null = null
    try {
      res = await processFigure(ctx, plan, i)
    } catch (e) {
      if (e instanceof CancelledError || ctx.signal.aborted) throw e
      log.warn(`Figure ${plan.figure_id ?? i + 1} dropped: ${(e as Error).message}`)
    }
    done++
    log.stage('plotting', 'running', `${done}/${plans.length} figures`)
    return res
  })

  const kept = results.filter((r): r is PlotResult & Record<string, unknown> => r !== null)
  await writeJSON(paths.plottingResultsFile, kept)
  return kept.map((r) => ({ image_path: r.image_path, caption: r.caption }))
}
