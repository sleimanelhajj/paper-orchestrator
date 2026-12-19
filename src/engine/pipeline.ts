/**
 * Orchestrates one paper run. Port of PaperOrchestra's methods/paper_writer(_with_plotting).py
 * (Copyright 2026 Google LLC, Apache-2.0), with the LLM layer replaced by the Claude/ChatGPT router.
 *
 * Stages:
 *   1. outline            (planner)
 *   2. literature ‖ plots (researcher, plotter + critic) — run in parallel
 *   3. section writing    (writer)
 *   4. refinement loop    (critic), compiles the PDF with LaTeX
 */
import { promises as fs } from 'fs'
import path from 'path'
import type { RunContext, RunPaths } from './types'
import { throwIfCancelled } from './types'
import { runOutlineAgent } from './agents/outline'
import { runLiteratureAgent } from './agents/literature'
import { runPlottingAgent, type PlotResult } from './agents/plotting'
import { runSectionWritingAgent } from './agents/section-writing'
import { runRefinementAgent } from './agents/refinement'

export function buildRunPaths(baseDir: string, ideaFileName: string, logFileName: string): RunPaths {
  const rawMaterialsDir = path.join(baseDir, 'raw_materials')
  const latexDir = path.join(baseDir, 'latex_writeup')
  const figuresDir = path.join(latexDir, 'figures')
  const litOutputDir = path.join(baseDir, 'literature_agent_output')
  return {
    baseDir,
    rawMaterialsDir,
    ideaFile: path.join(rawMaterialsDir, ideaFileName),
    experimentalLogFile: path.join(rawMaterialsDir, logFileName),
    latexDir,
    templateFile: path.join(latexDir, 'template.tex'),
    guidelinesFile: path.join(latexDir, 'guidelines.md'),
    figuresDir,
    figuresInfoFile: path.join(figuresDir, 'info.json'),
    outlineFile: path.join(baseDir, 'outline.json'),
    litOutputDir,
    citationMapFile: path.join(litOutputDir, 'citation_map.json'),
    plottingResultsFile: path.join(baseDir, 'plotting_results.json'),
    rawDraftFile: path.join(latexDir, 'raw_draft_paper.tex'),
    refinementDir: path.join(baseDir, 'content_refinement_workdir'),
    finalPdf: path.join(baseDir, 'final_paper.pdf'),
    finalTexDir: path.join(baseDir, 'final_latex')
  }
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

const IMAGE_EXT = /\.(pdf|png|jpe?g)$/i

/**
 * Runs the full pipeline. Assumes ctx.paths.rawMaterialsDir already holds a copy of the
 * user's materials, and templateDir is the chosen LaTeX template folder.
 * Returns the path of the final PDF.
 */
export async function runPipeline(ctx: RunContext, templateDir: string): Promise<string> {
  const { paths, log, signal, settings } = ctx

  // ---- setup ---------------------------------------------------------------
  log.stage('setup', 'running')
  for (const p of [paths.latexDir, paths.finalPdf, paths.refinementDir, paths.litOutputDir]) {
    await fs.rm(p, { recursive: true, force: true })
  }
  await fs.cp(templateDir, paths.latexDir, { recursive: true })
  await fs.mkdir(paths.figuresDir, { recursive: true })
  for (const [label, p] of [
    ['idea file', paths.ideaFile],
    ['experimental log', paths.experimentalLogFile],
    ['template.tex', paths.templateFile],
    ['guidelines.md', paths.guidelinesFile]
  ] as const) {
    if (!(await exists(p))) throw new Error(`Missing ${label}: ${p}`)
  }

  const usePlotting = settings.usePlotting && !!settings.toolchain.python
  if (settings.usePlotting && !settings.toolchain.python) {
    log.warn('Plot generation needs Python with matplotlib, which was not found. Using your own figures instead.')
  }
  if (!usePlotting) {
    const userFigures = path.join(paths.rawMaterialsDir, 'figures')
    if (await exists(userFigures)) {
      await fs.cp(userFigures, paths.figuresDir, { recursive: true })
    } else {
      log.warn('No figures folder in your materials. The paper will be written without figures.')
    }
  }
  log.stage('setup', 'done')
  await log.checkpoint?.()
  throwIfCancelled(signal)

  // ---- 1. outline ------------------------------------------------------------
  log.stage('outline', 'running')
  await runOutlineAgent(ctx)
  log.stage('outline', 'done')
  await log.checkpoint?.()
  throwIfCancelled(signal)

  // ---- 2. literature ‖ plotting ------------------------------------------
  log.stage('literature', 'running')
  log.stage('plotting', usePlotting ? 'running' : 'skipped')
  const [, plots] = await Promise.all([
    runLiteratureAgent(ctx).then(() => log.stage('literature', 'done')),
    usePlotting
      ? runPlottingAgent(ctx).then((r) => {
          log.stage('plotting', 'done', `${r.length} figures`)
          return r
        })
      : Promise.resolve([] as PlotResult[])
  ])
  await log.checkpoint?.()
  throwIfCancelled(signal)

  // figures/info.json: generated plots, or the user's own figures (no captions)
  const figuresInfo: { name: string; caption: string }[] = []
  if (usePlotting) {
    for (const plot of plots) {
      const src = path.join(paths.baseDir, plot.image_path)
      if (!(await exists(src))) continue
      const dst = path.join(paths.latexDir, plot.image_path)
      await fs.mkdir(path.dirname(dst), { recursive: true })
      await fs.copyFile(src, dst)
      figuresInfo.push({ name: path.basename(dst), caption: plot.caption ?? '' })
    }
  } else {
    for (const f of await fs.readdir(paths.figuresDir).catch(() => [] as string[])) {
      if (IMAGE_EXT.test(f)) figuresInfo.push({ name: f, caption: '' })
    }
  }
  await fs.writeFile(paths.figuresInfoFile, JSON.stringify(figuresInfo, null, 2))

  // literature outputs feed the next stages
  await fs.copyFile(path.join(paths.litOutputDir, 'outline_v1.json'), paths.outlineFile)
  await fs.copyFile(path.join(paths.litOutputDir, 'updated_template.tex'), paths.templateFile)
  await fs.copyFile(path.join(paths.litOutputDir, 'references.bib'), path.join(paths.latexDir, 'references.bib'))

  // ---- 3. section writing ----------------------------------------------------
  log.stage('writing', 'running')
  await runSectionWritingAgent(ctx)
  log.stage('writing', 'done')
  await log.checkpoint?.()
  throwIfCancelled(signal)

  // ---- 4. refinement ---------------------------------------------------------
  log.stage('refinement', 'running')
  await fs.mkdir(paths.refinementDir, { recursive: true })
  await fs.cp(paths.latexDir, paths.refinementDir, { recursive: true })
  const pdf = await runRefinementAgent(ctx)
  log.stage('refinement', 'done')
  await log.checkpoint?.()
  throwIfCancelled(signal)

  // ---- finalize ------------------------------------------------------------
  log.stage('finalize', 'running')
  if (!(await exists(pdf))) throw new Error(`Refinement did not produce a PDF at ${pdf}`)
  await fs.copyFile(pdf, paths.finalPdf)
  await fs.rm(paths.finalTexDir, { recursive: true, force: true })
  await fs.cp(path.dirname(pdf), paths.finalTexDir, {
    recursive: true,
    filter: (src) => !/\.(aux|log|out|blg|bbl|fls|fdb_latexmk|synctex\.gz)$/i.test(src)
  })
  log.stage('finalize', 'done')
  log.info(`Final PDF: ${paths.finalPdf}`)
  return paths.finalPdf
}
