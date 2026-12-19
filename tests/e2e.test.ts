/**
 * End-to-end test: runs the REAL runPipeline (real agents, real tectonic, real Python/matplotlib)
 * with a scripted fake LLM and a stubbed Semantic Scholar. Skipped if the toolchain is missing.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { existsSync, promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import type { LLMClient, LLMRequest, RunContext, StageId, StageStatus } from '../src/engine/types'
import { buildRunPaths, runPipeline } from '../src/engine/pipeline'
import { configureScholarTiming } from '../src/engine/scholar'

const ROOT = path.resolve(__dirname, '..')
const TECTONIC = 'C:\\Users\\Sleiman\\bin\\tectonic.exe'
const PYTHON = 'C:\\Python312\\python.exe'
const toolsOk = existsSync(TECTONIC) && existsSync(PYTHON)

// ---- scripted Semantic Scholar -------------------------------------------------------------------
const S2_PAPERS = [
  ['Gradient Episodic Memory for Continual Learning', ['David Lopez-Paz', 'Marc Ranzato'], 'NeurIPS', 2017, 'Gem'],
  ['Dark Experience for General Continual Learning: a Strong, Simple Baseline', ['Pietro Buzzega', 'Matteo Boschini', 'Angelo Porrello', 'Davide Abati', 'Simone Calderara'], 'NeurIPS', 2020, 'Der'],
  ['Rethinking Experience Replay: a Bag of Tricks for Continual Learning', ['Pietro Buzzega', 'Matteo Boschini'], 'ICPR', 2021, 'Tricks'],
  ['Overcoming Catastrophic Forgetting in Neural Networks', ['James Kirkpatrick', 'Razvan Pascanu'], 'PNAS', 2017, 'Ewc'],
  ['Learning to Prompt for Continual Learning', ['Zifeng Wang', 'Zizhao Zhang', 'Chen-Yu Lee'], 'CVPR', 2022, 'L2p']
].map(([title, authors, venue, year, tag], i) => ({
  paperId: `p${i}`,
  title,
  authors: (authors as string[]).map((name) => ({ name })),
  venue,
  year,
  abstract: `${title}. We study continual learning with replay buffers and show that careful sample selection reduces catastrophic forgetting on image classification benchmarks.`,
  citationCount: 1000 - i * 100,
  publicationDate: `${year}-06-15`,
  externalIds: { DOI: `10.1000/${tag}` },
  citationStyles: {
    bibtex: `@Article{Orig${i},\n author = {${(authors as string[]).join(' and ')}},\n booktitle = {${venue}},\n title = {${title}},\n year = {${year}}\n}`
  }
}))

// ---- scripted LLM --------------------------------------------------------------------------------
const OUTLINE = {
  plotting_plan: [
    {
      figure_id: 'fig_accuracy',
      title: 'Accuracy of replay methods',
      plot_type: 'plot',
      data_source: 'experimental_log.md',
      objective: 'Bar chart comparing final average accuracy on Split-CIFAR-100 for buffer size 200 and 500.',
      aspect_ratio: '16:9'
    }
  ],
  intro_related_work_plan: {
    introduction_strategy: {
      hook_hypothesis: 'Continual learning is needed for deployed vision systems.',
      problem_gap_hypothesis: 'Replay buffers are filled with samples chosen without regard to forgetting.',
      search_directions: ['catastrophic forgetting continual learning', 'experience replay for class-incremental learning']
    },
    related_work_strategy: {
      overview: 'Replay-based continual learning.',
      subsections: [
        {
          subsection_title: '2.1 Replay-based methods',
          methodology_cluster: 'Experience replay',
          sota_investigation_mission: 'Find replay baselines.',
          limitation_hypothesis: 'They ignore sample difficulty.',
          limitation_search_queries: ['experience replay continual learning baseline'],
          bridge: 'ConGate gates samples by confidence.'
        }
      ]
    }
  },
  section_plan: [
    {
      section_title: 'Methodology',
      subsections: [
        {
          subsection_title: '3.1 Confidence gating',
          content_bullets: ['Define the confidence band.', 'Explain the buffer update.'],
          citation_hints: ['Gradient Episodic Memory for Continual Learning']
        }
      ]
    }
  ]
}

function reviewJson(overall: number): Record<string, unknown> {
  return {
    summary: 'The paper proposes confidence-gated replay for continual learning.',
    strengths: ['Clear idea', 'Consistent gains over baselines'],
    weaknesses: ['Limited to two benchmarks'],
    questions: ['How sensitive is the band?'],
    Originality: 3,
    Quality: 3,
    Clarity: 3,
    Significance: 3,
    Soundness: 3,
    Presentation: 3,
    Contribution: 3,
    Overall: overall,
    Confidence: 4,
    decision: 'Accept'
  }
}

function fence(lang: string, body: string): string {
  return '```' + lang + '\n' + body + '\n```'
}

function between(text: string, start: string, end: string): string {
  const i = text.indexOf(start)
  if (i < 0) throw new Error(`marker not found: ${start}`)
  const from = i + start.length
  const j = text.indexOf(end, from)
  return text.slice(from, j < 0 ? undefined : j)
}

const MATPLOTLIB_CODE = `import matplotlib.pyplot as plt
methods = ["Random", "Reservoir", "ER-ACE", "ConGate"]
b200 = [24.1, 25.3, 29.8, 33.4]
b500 = [33.6, 34.2, 38.5, 41.7]
x = range(len(methods))
fig, ax = plt.subplots(figsize=(6, 3.4))
ax.bar([i - 0.2 for i in x], b200, width=0.4, label="Buffer 200")
ax.bar([i + 0.2 for i in x], b500, width=0.4, label="Buffer 500")
ax.set_xticks(list(x))
ax.set_xticklabels(methods)
ax.set_ylabel("Final average accuracy (%)")
ax.legend()
fig.savefig(OUTPUT_PATH, dpi=150, bbox_inches="tight")
`

interface Fake {
  llm: LLMClient
  calls: { label: string; role: string; images?: string[] }[]
}

function makeFakeLLM(): Fake {
  const calls: Fake['calls'] = []
  let writerTex = ''

  const answer = (req: LLMRequest): string | Record<string, unknown> => {
    const label = req.label ?? ''
    const prompt = req.prompt

    if (label === 'outline') return OUTLINE as unknown as Record<string, unknown>

    // ---- literature ----
    if (label === 'literature: plan queries') {
      return { queries: ['continual learning experience replay', 'catastrophic forgetting replay buffer'] }
    }
    if (label === 'literature: filter results') {
      return { selected: [0, 1, 2, 3].map((index) => ({ index, reason: 'Relevant replay / forgetting work.' })) }
    }
    if (label === 'literature: pick paper') return { selected: [{ index: 0, reason: 'Exact match.' }] }
    if (label === 'literature: write intro & related work') {
      const payload = JSON.parse(prompt.slice(prompt.indexOf('\n\n') + 2))
      const keys: string[] = payload.citation_checklist
      const k = (i: number): string => keys[Math.min(i, keys.length - 1)]
      let tex: string = payload['template.tex']
      tex = tex.replace(
        'Introduction here.',
        `Continual learning aims to train models on a stream of tasks without forgetting earlier ones~\\cite{${k(0)},${k(3)}}. ` +
          `Experience replay is a strong baseline~\\cite{${k(1)}}, yet buffers are filled without regard to how informative each sample is. ` +
          `We propose ConGate, a confidence-gated buffer update that keeps samples in a mid-confidence band.`
      )
      tex = tex.replace(
        'Related work here.',
        `Replay-based methods store a small set of past samples~\\cite{${k(0)}}. ` +
          `Dark experience replay also stores logits~\\cite{${k(1)}}, and bag-of-tricks studies tune replay~\\cite{${k(2)}}. ` +
          `Regularisation approaches~\\cite{${k(3)}} constrain weight changes instead.`
      )
      return fence('latex', tex)
    }

    // ---- plotting ----
    if (/^plot [^:]+: plan$/.test(label)) {
      return '**Detailed Description:** A grouped bar chart with four methods on the x axis and final average accuracy on the y axis; two bars per method for buffer sizes 200 and 500.'
    }
    if (/^plot [^:]+: style$/.test(label)) {
      return '**Detailed Description:** A grouped bar chart (colour-blind safe palette, readable fonts) with four methods and two buffer sizes, y axis labelled "Final average accuracy (%)".'
    }
    if (/^plot [^:]+: code$/.test(label)) return fence('python', MATPLOTLIB_CODE)
    if (/^plot [^:]+: critic \d+$/.test(label)) {
      return { critic_suggestions: 'No changes needed.', revised_description: 'No changes needed.' }
    }
    if (/^plot [^:]+: caption$/.test(label)) {
      return 'Final average accuracy (%) of replay methods on Split-CIFAR-100 for buffer sizes 200 and 500. ConGate is best in both settings.'
    }

    // ---- section writing ----
    if (label === 'section writing') {
      const keys = [...prompt.matchAll(/--- Key: (\S+) ---/g)].map((m) => m[1])
      const fig = prompt.match(/Filename: (\S+)/)?.[1] ?? 'fig_accuracy.png'
      let tex = between(prompt, 'FILL MISSING SECTIONS.) ---\n', '\n**INSTRUCTION**')
      const cite = keys.length ? `~\\cite{${keys[0]}}` : ''
      const rep = (from: string, to: string): void => {
        if (!tex.includes(from)) throw new Error(`template placeholder missing: ${from}`)
        tex = tex.replace(from, to)
      }
      rep('Abstract here.', 'Replay buffers help neural networks avoid catastrophic forgetting, but which samples to keep matters. We introduce ConGate, a confidence-gated buffer update, and show gains of 3.6 points on Split-CIFAR-100 over ER-ACE with a buffer of 200 samples.')
      rep(
        'Methodology here.',
        `ConGate keeps a sample in the replay buffer only if the model confidence $c$ for its label lies in a band $[0.3, 0.7]$${cite}. ` +
          `Samples outside the band are either already learned or too noisy to help.\n\n` +
          `\\begin{figure}[t]\n\\centering\n\\includegraphics[width=\\linewidth]{figures/${fig}}\n\\caption{Final average accuracy of replay methods on Split-CIFAR-100.}\n\\label{fig:acc}\n\\end{figure}`
      )
      rep(
        'Experimental setup, results, and analysis here.',
        `We use ResNet-18 trained from scratch on Split-CIFAR-100 with buffers of 200 and 500 samples; results are averaged over 5 seeds. ` +
          `Figure~\\ref{fig:acc} and Table~\\ref{tab:main} show that ConGate outperforms all baselines.\n\n` +
          `\\begin{table}[t]\n\\centering\n\\small\n\\begin{tabular}{lcc}\n\\hline\nMethod & Buf. 200 & Buf. 500 \\\\\n\\hline\n` +
          `Random replay & 24.1 & 33.6 \\\\\nReservoir & 25.3 & 34.2 \\\\\nER-ACE & 29.8 & 38.5 \\\\\nConGate (ours) & 33.4 & 41.7 \\\\\n\\hline\n\\end{tabular}\n` +
          `\\caption{Final average accuracy (\\%) on Split-CIFAR-100.}\n\\label{tab:main}\n\\end{table}`
      )
      rep('Conclusion here.', 'We presented ConGate, a simple confidence-gated replay policy that improves continual learning accuracy and reduces forgetting.')
      writerTex = tex
      return fence('latex', tex)
    }

    // ---- refinement ----
    const rev = label.match(/^review (initial|v\d+) \((\d)\/3\)$/)
    if (rev) return reviewJson(rev[1] === 'v1' ? 6 : 5)
    const meta = label.match(/^meta-review (initial|v\d+)$/)
    if (meta) return reviewJson(meta[1] === 'v1' ? 6 : 5)
    const round = label.match(/^refinement round (\d+)$/)
    if (round) {
      const tex = writerTex.replace('\\end{document}', `% refinement round ${round[1]}\n\\end{document}`)
      return fence('json', JSON.stringify({ changes: ['Clarified the method section'] })) + '\n\n' + fence('latex', tex)
    }
    if (label === 'formatting review') {
      return { figure_and_tables: { fig1: { detected_issue: 'None' } }, other_issues: [] }
    }
    throw new Error(`Unscripted LLM call: ${label}`)
  }

  const llm: LLMClient = {
    async complete(req) {
      calls.push({ label: req.label ?? '', role: req.role, images: req.images })
      const a = answer(req)
      return typeof a === 'string' ? a : JSON.stringify(a)
    },
    async completeJSON<T>(req: LLMRequest) {
      calls.push({ label: req.label ?? '', role: req.role, images: req.images })
      const a = answer(req)
      return (typeof a === 'string' ? JSON.parse(a.replace(/^```json\s*|```\s*$/g, '')) : a) as T
    }
  }
  return { llm, calls }
}

// ---- the test ------------------------------------------------------------------------------------
describe('end-to-end pipeline (real agents, scripted LLM)', () => {
  let tmp: string
  beforeAll(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'po-e2e-'))
    configureScholarTiming({ s2IntervalMs: 0, s2KeyedIntervalMs: 0, openAlexIntervalMs: 0, retryBaseMs: 1 })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(typeof input === 'object' && input && 'url' in input ? (input as Request).url : input)
        if (url.includes('api.semanticscholar.org')) {
          return new Response(JSON.stringify({ total: S2_PAPERS.length, data: S2_PAPERS }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
          })
        }
        return new Response('not found', { status: 404 })
      })
    )
  })
  afterAll(async () => {
    vi.unstubAllGlobals()
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined)
  })

  it.skipIf(!toolsOk)(
    'produces a compiled PDF and final_latex from idea + experimental log',
    async () => {
      const base = path.join(tmp, 'run')
      const paths = buildRunPaths(base, 'idea.md', 'experimental_log.md')
      await fs.mkdir(paths.rawMaterialsDir, { recursive: true })
      for (const f of ['idea.md', 'experimental_log.md']) {
        await fs.copyFile(path.join(ROOT, 'examples', 'sample-materials', f), path.join(paths.rawMaterialsDir, f))
      }

      const stages: [StageId, StageStatus][] = []
      const warnings: string[] = []
      const { llm, calls } = makeFakeLLM()
      const ctx: RunContext = {
        llm,
        log: {
          info() {},
          warn: (m) => warnings.push(m),
          error: (m) => warnings.push('ERROR ' + m),
          stage: (s, st) => stages.push([s, st])
        },
        signal: new AbortController().signal,
        paths,
        settings: {
          sources: { indexes: ['s2', 'openalex'] },
          provider: 'claude',
          researchCutoff: '2026-12',
          usePlotting: true,
          maxReflections: 2,
          plottingCriticRounds: 2,
          concurrency: 2,
          toolchain: { latex: { kind: 'tectonic', path: TECTONIC }, python: PYTHON }
        }
      }

      const started = Date.now()
      const pdf = await runPipeline(ctx, path.join(ROOT, 'resources', 'templates', 'cvpr2025'))
      console.log(`e2e pipeline took ${((Date.now() - started) / 1000).toFixed(1)}s; warnings:\n${warnings.join('\n')}`)

      // final PDF
      expect(pdf).toBe(paths.finalPdf)
      const pdfBytes = await fs.readFile(paths.finalPdf)
      expect(pdfBytes.subarray(0, 4).toString('latin1')).toBe('%PDF')

      // final_latex has the tex and the bib
      const finalFiles = await fs.readdir(paths.finalTexDir)
      expect(finalFiles).toContain('final_refined_paper.tex')
      expect(finalFiles).toContain('references.bib')
      const tex = await fs.readFile(path.join(paths.finalTexDir, 'final_refined_paper.tex'), 'utf8')
      const bib = await fs.readFile(path.join(paths.finalTexDir, 'references.bib'), 'utf8')

      // every stage done
      for (const s of ['setup', 'outline', 'literature', 'plotting', 'writing', 'refinement', 'finalize'] as StageId[]) {
        expect(stages, `stage ${s}`).toContainEqual([s, 'done'])
      }
      expect(stages.filter(([, st]) => st === 'failed')).toEqual([])

      // roles
      const roles = new Set(calls.map((c) => c.role))
      for (const r of ['planner', 'researcher', 'writer', 'plotter', 'critic']) expect(roles).toContain(r)

      // citations resolve against references.bib
      const bibKeys = new Set([...bib.matchAll(/@\w+\s*\{\s*([^,\s]+)\s*,/g)].map((m) => m[1]))
      expect(bibKeys.size).toBeGreaterThan(0)
      const cited = [...tex.matchAll(/\\cite[a-z]*\{([^}]*)\}/g)].flatMap((m) => m[1].split(',').map((k) => k.trim()))
      expect(cited.length).toBeGreaterThan(0)
      expect(cited.some((k) => bibKeys.has(k))).toBe(true)
      expect(cited.filter((k) => !bibKeys.has(k))).toEqual([])

      // generated figure was produced, passed to the writer, and included
      const figPng = path.join(paths.latexDir, 'figures', 'fig_accuracy.png')
      expect((await fs.stat(figPng)).size).toBeGreaterThan(1000)
      const writerCall = calls.find((c) => c.label === 'section writing')
      expect(writerCall?.images?.some((p) => p.endsWith('fig_accuracy.png'))).toBe(true)
      expect(tex).toMatch(/\\includegraphics[^{]*\{figures\/fig_accuracy\.png\}/)
      expect(finalFiles).toContain('figures')
    },
    5 * 60_000
  )
})
