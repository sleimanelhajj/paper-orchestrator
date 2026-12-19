/**
 * Outline agent. Port of PaperOrchestra methods/agents/outline_agent.py
 * (Copyright 2026 Google LLC, Apache-2.0). One planner call -> outline.json.
 */
import type { RunContext } from '../types'
import { throwIfCancelled } from '../types'
import { readText, writeJSON } from '../util'
import { outlineAgentSystemPrompt } from '../prompts/outline'
import { withSkills } from '../skills'

export async function runOutlineAgent(ctx: RunContext): Promise<void> {
  const { paths, settings, llm, log, signal } = ctx
  log.stage('outline', 'running', 'reading inputs')

  const [idea, expLog, template, guidelines] = await Promise.all([
    readText(paths.ideaFile),
    readText(paths.experimentalLogFile),
    readText(paths.templateFile),
    readText(paths.guidelinesFile)
  ])
  throwIfCancelled(signal)

  const prompt = [
    "'idea.md':\n" + idea,
    "'experimental_log.md':\n" + expLog,
    "'template.tex':\n" + template,
    guidelines
  ].join('\n\n')

  log.stage('outline', 'running', 'planning the paper outline')
  const outline = await llm.completeJSON<Record<string, unknown>>({
    role: 'planner',
    system: withSkills(outlineAgentSystemPrompt(settings.researchCutoff), settings.skills?.filter(s => s.outline)),
    prompt,
    label: 'outline'
  })
  throwIfCancelled(signal)

  if (!outline || typeof outline !== 'object' || Array.isArray(outline)) {
    throw new Error('Outline agent returned something other than a JSON object')
  }
  for (const key of ['plotting_plan', 'intro_related_work_plan', 'section_plan']) {
    if (!(key in outline)) log.warn(`Outline is missing the "${key}" key`)
  }
  await writeJSON(paths.outlineFile, outline)
  log.info(`outline.json written to ${paths.outlineFile}`)
}
