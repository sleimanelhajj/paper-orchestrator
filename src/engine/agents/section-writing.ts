/**
 * Section writing agent. Port of PaperOrchestra methods/agents/section_writing_agent.py
 * (Copyright 2026 Google LLC, Apache-2.0).
 *
 * Upstream writes the whole paper in ONE call (template + all inputs -> full compilable LaTeX),
 * so this port does the same: a single 'writer' call, with raster figures attached as images.
 */
import path from 'path'
import type { RunContext } from '../types'
import { throwIfCancelled } from '../types'
import { pathExists, readText, writeText } from '../util'
import { SECTION_WRITING_SYSTEM_PROMPT } from '../prompts/section-writing'
import { withSkills } from '../skills'

interface FigureInfo {
  name?: string
  caption?: string
}
interface CitationEntry {
  title?: string
  authors?: string[]
  year?: number | string
  abstract?: string
  access?: string
  pdfEvidence?: string
}

async function readFileOrError(p: string): Promise<string> {
  try {
    return await readText(p)
  } catch {
    return `[Error: File ${p} not found]`
  }
}

async function readJsonOr<T>(p: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readText(p)) as T
  } catch {
    return fallback
  }
}

function figureName(fig: FigureInfo, idx: number): string {
  let name = fig.name || `figure_${idx}.jpg`
  if (!/\.(png|jpg|pdf)$/.test(name)) name += '.png'
  return name
}

export function formatFiguresContext(figures: FigureInfo[]): string {
  if (!figures.length) return 'No figures provided.'
  let ctx = '### AVAILABLE FIGURES LIST\n'
  figures.forEach((fig, i) => {
    ctx += `Item ${i + 1}:\n`
    ctx += `  - Filename: ${figureName(fig, i + 1)}\n`
    ctx += `  - Caption: ${fig.caption ?? 'No caption provided.'}\n`
    ctx += '--------------------------------------------------\n'
  })
  return ctx
}

export function formatCitationLibrary(map: Record<string, CitationEntry>): string {
  const keys = Object.keys(map ?? {})
  if (!keys.length) return 'No citation data provided.'
  let ctx = '### REFERENCE LIBRARY (Use these keys for \\cite{})\n'
  for (const key of keys) {
    const d = map[key] ?? {}
    const list = d.authors ?? []
    let authors = list.slice(0, 3).join(', ')
    if (list.length > 3) authors += ' et al.'
    ctx += `--- Key: ${key} ---\n`
    ctx += `Title: ${d.title ?? 'Unknown Title'}\n`
    ctx += `Authors: ${authors} (${d.year ?? 'N/A'})\n`
    if (d.access) ctx += `Evidence: ${d.access}\n`
    if (d.pdfEvidence) ctx += `PDF notes: ${d.pdfEvidence}\n`
    ctx += `Abstract: ${d.abstract ?? 'No abstract available.'}\n\n`
  }
  return ctx
}

/** Upstream parse_gemini_latex_results: first ```latex fence, else the raw response. */
export function parseLatexResponse(response: string): string {
  const m = response.trim().match(/```latex\s*([\s\S]*?)\s*```/)
  return m ? m[1] : response
}

export async function runSectionWritingAgent(ctx: RunContext): Promise<void> {
  const { paths, llm, log, signal } = ctx
  log.stage('writing', 'running', 'reading inputs')

  const [outline, template, idea, expLog, guidelines] = await Promise.all([
    readFileOrError(paths.outlineFile),
    readFileOrError(paths.templateFile),
    readFileOrError(paths.ideaFile),
    readFileOrError(paths.experimentalLogFile),
    readFileOrError(paths.guidelinesFile)
  ])
  const citationMap = await readJsonOr<Record<string, CitationEntry>>(paths.citationMapFile, {})
  const rawFigures = await readJsonOr<FigureInfo[]>(paths.figuresInfoFile, [])
  const figures = Array.isArray(rawFigures) ? rawFigures : []

  const figuresDir = path.dirname(paths.figuresInfoFile)
  const images: string[] = []
  for (let i = 0; i < figures.length; i++) {
    if (!figures[i].name) continue
    const name = figureName(figures[i], i + 1)
    if (name.endsWith('.pdf')) continue // only raster images can be shown to the model
    const p = path.join(figuresDir, name)
    if (await pathExists(p)) images.push(p)
  }
  throwIfCancelled(signal)

  const prompt = `
Here are the input materials for the paper.

--- INPUT: outline.json (Structure & Citation Candidates) ---
${outline}

--- INPUT: citation_map.json (Reference Library) ---
${formatCitationLibrary(citationMap)}

--- INPUT: idea.md (Technical Method Details) ---
${idea}

--- INPUT: experimental_log.md (Raw Data for Tables) ---
${expLog}

--- INPUT: figures_list (Available Figure Files) ---
${formatFiguresContext(figures)}

--- INPUT: conference_guidelines.md ---
${guidelines}

--- INPUT: template.tex (DO NOT CHANGE EXISTING TEXT. FILL MISSING SECTIONS.) ---
${template}

**INSTRUCTION**: 
1. Identify missing sections in \`template.tex\`.
2. Generate LaTeX content for those sections based on \`outline.json\`.
3. Construct tables using data from \`experimental_log.md\`.
4. Insert figures using the filenames from the 'figures_list' input.
5. Use citations from the Reference Library.
6. Return the **full** compilable LaTeX file.
`

  const skills = ctx.settings.skills ?? []
  if (skills.length) log.info(`Applying skills: ${skills.map((s) => s.name).join(', ')}`)
  const system = withSkills(SECTION_WRITING_SYSTEM_PROMPT, skills)

  let latex = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    log.stage('writing', 'running', `writing the full paper (${images.length} figure images attached)`)
    const response = await llm.complete({
      role: 'writer',
      system,
      prompt,
      images: images.length ? images : undefined,
      label: 'section writing'
    })
    throwIfCancelled(signal)
    latex = parseLatexResponse(response).trim()
    // upstream retries when the parsed response is None; also require a real LaTeX document
    if (latex && /\\begin\{document\}/.test(latex)) break
    log.warn(`Writer returned no complete LaTeX document (attempt ${attempt}/2)`)
    latex = ''
  }
  if (!latex) throw new Error('Section writing agent did not return a LaTeX document')

  await writeText(paths.rawDraftFile, latex)
  log.info(`Draft saved to ${paths.rawDraftFile}`)
}
