import { promises as fs } from 'fs'
import { join } from 'path'
import type { TemplateInfo, VenueKind } from '../shared/ipc'

type Layout = 'article' | 'ieee' | 'acm' | 'elsevier' | 'acl' | 'lncs'
export interface DraftVenue {
  id: string
  name: string
  kind: VenueKind
  field: string
  subfield: string
  topic: string
  keywords: string
  layout: Layout
  url?: string
  note?: string
}

// These are authoring defaults. No dates, limits or venue policies are inferred from bibliographic data.
const fields: Record<string, [string, string, string]> = {
  'AI and machine learning': ['Methodology', 'Experiments and Analysis', 'Separate training and evaluation splits. Explain baselines, uncertainty across seeds, ablations, and computational cost when reported.'],
  'Bioinformatics': ['Data and Methods', 'Biological Validation', 'Document identifiers, database versions, similarity filtering, leakage controls and independent biological validation.'],
  'Computer Science': ['Design and Implementation', 'Evaluation', 'Define the workload, baselines, platform, scaling behavior and reproducibility conditions. Separate system costs from model costs.'],
  'Medicine': ['Study Design and Participants', 'Results', 'Describe selection, endpoints, missing data, effect sizes, uncertainty and limitations of generalization. Confirm ethics and consent from the materials.'],
  'Nursing': ['Setting and Care Protocol', 'Patient and Staff Outcomes', 'Document care setting, implementation fidelity, patient perspectives and possible confounding by staffing or case mix.'],
  'Health Professions': ['Participants and Assessments', 'Clinical Outcomes', 'Detail recruitment, assessment reliability, follow-up, adverse events where recorded and implications for practice.'],
  'Veterinary': ['Animals and Procedures', 'Results', 'Identify species, experimental units, husbandry, welfare oversight and missing observations.'],
  'Dentistry': ['Materials and Clinical Methods', 'Findings', 'Specify specimen preparation or patient selection, measurement calibration and clustering of observations by patient.'],
  'Neuroscience': ['Experimental Procedures', 'Results', 'Specify the recording or imaging pipeline, exclusions, units of analysis, repeated measures and multiple comparisons.'],
  'Psychology': ['Participants and Procedure', 'Analyses and Results', 'Distinguish exploratory from prespecified tests. Describe measures, reliability, exclusions, effect sizes and uncertainty.'],
  'Biochemistry, Genetics and Molecular Biology': ['Materials and Methods', 'Results', 'Separate biological and technical replicates. Report sample processing, controls, assay conditions and accession identifiers if supplied.'],
  'Immunology and Microbiology': ['Materials and Methods', 'Results', 'Identify sample provenance, appropriate controls, replicate structure, reporting limitations and existing data accessions.'],
  'Pharmacology, Toxicology and Pharmaceutics': ['Materials and Study Design', 'Results', 'Report exposure units, comparators, model assumptions, adverse events and translation limits when applicable.'],
  'Agricultural and Biological Sciences': ['Study Sites and Sampling', 'Results', 'Document species, sampling units, field or laboratory conditions, seasonality, replication and site effects.'],
  'Environmental Science': ['Study Area and Methods', 'Results', 'Describe sampling coverage, spatial and temporal scale, detection limits, confounders and uncertainty in extrapolation.'],
  'Earth and Planetary Sciences': ['Observations and Methods', 'Results', 'Explain coordinate systems, time windows, calibration, resolution and uncertainty propagation.'],
  'Engineering': ['System Design', 'Experimental Validation', 'Report design constraints, instrumentation, calibration, operating conditions and error relative to baselines.'],
  'Energy': ['System Boundaries and Methods', 'Performance and Sensitivity', 'State energy units, boundary assumptions, time horizon, efficiency and sensitivity to operating scenarios.'],
  'Chemical Engineering': ['Process and Methods', 'Results and Analysis', 'Describe operating conditions, balances, transport assumptions, measurement error and scaling limitations.'],
  'Materials Science': ['Materials and Characterization', 'Results', 'Connect processing, microstructure and performance. Report specimen variability and measurement uncertainty.'],
  'Chemistry': ['Experimental Methods', 'Results', 'Use consistent units and notation. Tie conclusions to reported characterization data, controls and uncertainty.'],
  'Physics and Astronomy': ['Model and Observations', 'Results', 'State approximations, units, calibration, statistical and systematic uncertainties, and consistency checks.'],
  'Mathematics': ['Definitions and Assumptions', 'Main Results and Proofs', 'Define notation and hypotheses. Distinguish conjecture, numerical evidence and established results. Mark missing proof steps explicitly.'],
  'Decision Sciences': ['Model and Assumptions', 'Computational Results', 'Define objectives and constraints. Evaluate robustness, computational effort and sensitivity to assumptions.'],
  'Economics, Econometrics and Finance': ['Data and Identification Strategy', 'Estimates and Robustness', 'Describe sample construction, identification assumptions, standard errors and robustness checks. Separate associations from causal estimates.'],
  'Business, Management and Accounting': ['Theory and Research Design', 'Findings', 'Define constructs, measurement validity, sampling, alternative explanations and scope of managerial implications.'],
  'Social Sciences': ['Research Design and Evidence', 'Findings', 'Explain sampling, context, identification or coding procedures, positionality where relevant and limits to generalization.'],
  'Arts and Humanities': ['Sources and Approach', 'Analysis', 'Ground interpretations in the supplied corpus and scholarship. Preserve provenance, distinguish quotations and paraphrases, and consider counterreadings.'],
  'Multidisciplinary': ['Methods', 'Results', 'Explain the main question across disciplines, define specialist terms and relate conclusions to the strength of the evidence.']
}

const additional: [string, string, string, Layout, string, string][] = [
  ['eccv', 'European Conference on Computer Vision (ECCV)', 'AI and machine learning', 'lncs', 'https://eccv.ecva.net/', 'Document the evaluation protocol, visual comparisons, dataset terms and representative failure cases.'],
  ['uai', 'Conference on Uncertainty in Artificial Intelligence (UAI)', 'AI and machine learning', 'article', 'https://www.auai.org/', 'State probabilistic assumptions, approximations, calibration measures and uncertainty diagnostics.'],
  ['icse', 'International Conference on Software Engineering (ICSE)', 'Computer Science', 'acm', 'https://www.icse-conferences.org/', 'Explain project selection, reproducible artifacts, study questions and threats to validity.'],
  ['vldb', 'International Conference on Very Large Data Bases (VLDB)', 'Computer Science', 'article', 'https://www.vldb.org/', 'Report dataset size, query mix, indexing and tuning, throughput, latency distributions and resource costs.'],
  ['ndss', 'Network and Distributed System Security Symposium (NDSS)', 'Computer Science', 'article', 'https://www.ndss-symposium.org/', 'Describe the evaluation boundaries, consent, responsible disclosure, limitations and defensive implications.'],
  ['osdi', 'USENIX Symposium on Operating Systems Design and Implementation (OSDI)', 'Computer Science', 'article', 'https://www.usenix.org/conferences', 'Explain the system architecture, design tradeoffs, scalability and resource saturation under the stated workloads.'],
  ['nsdi', 'USENIX Symposium on Networked Systems Design and Implementation (NSDI)', 'Computer Science', 'article', 'https://www.usenix.org/conferences', 'Specify network topology, realistic traffic, testbed constraints, tail latency and failure assumptions.'],
  ['fast', 'USENIX Conference on File and Storage Technologies (FAST)', 'Computer Science', 'article', 'https://www.usenix.org/conferences', 'Describe storage hardware, trace selection, caching, durability and recovery assumptions.'],
  ['coling', 'International Conference on Computational Linguistics (COLING)', 'AI and machine learning', 'acl', 'https://aclanthology.org/venues/coling/', 'Report language coverage, annotation, inter-annotator agreement, splits and per-language evaluation.'],
  ['conll', 'Conference on Computational Natural Language Learning (CoNLL)', 'AI and machine learning', 'acl', 'https://aclanthology.org/venues/conll/', 'Discuss linguistic assumptions, representation choices, training resources and cross-domain generalization.'],
  ['aacl', 'Asia-Pacific Chapter of the Association for Computational Linguistics (AACL)', 'AI and machine learning', 'acl', 'https://aclanthology.org/venues/aacl/', 'Explain multilingual coverage, low-resource evaluation, data rights and limits of cross-language comparisons.'],
  ['icdm', 'IEEE International Conference on Data Mining (ICDM)', 'AI and machine learning', 'ieee', 'https://www.computer.org/conferences/calendar', 'Include data provenance, sparsity, sampling, scalability, baseline quality and sensitivity studies.']
]
export const extraVenues: DraftVenue[] = additional.map(([id, name, field, layout, url, note]) =>
  ({ id, name, field, kind: 'conference', layout, url, note, subfield: '', topic: '', keywords: '' }))

const labels: Record<Layout, string> = {
  article: 'LaTeX article', ieee: 'IEEEtran', acm: 'ACM acmart', elsevier: 'Elsevier preprint', acl: 'ACL review', lncs: 'Springer LNCS'
}

export function draftInfo(v: DraftVenue): TemplateInfo {
  return {
    id: 'draft-' + v.id, name: v.name + (v.kind === 'journal' ? ' (Journal)' : ' (Conference)'),
    field: v.field, kind: v.kind, builtIn: true, draft: true,
    keywords: [v.keywords, v.subfield, v.topic].join(' '),
    summary: [labels[v.layout], v.note || v.subfield || v.field, 'Check current author instructions.'].join(' · ')
  }
}

const raw = String.raw
function front(v: DraftVenue): [string, string] {
  const abstract = raw`\begin{abstract}
%%%%%%%%% ABSTRACT %%%%%%%%%
Abstract here.
%%%%%%%%% ABSTRACT %%%%%%%%%
\end{abstract}`
  const packages = raw`\usepackage{graphicx}
\usepackage{booktabs}
\usepackage{amsmath,amssymb}
\graphicspath{{figures/}}`
  const title = raw`\title{My Title}
\author{Anonymous Authors}`
  if (v.layout === 'acm') return [raw`\documentclass[sigconf,anonymous,review]{acmart}
\usepackage{booktabs}
\graphicspath{{figures/}}
\setcopyright{none}
\settopmatter{printacmref=false}
${title}
\affiliation{\institution{Anonymous Institution}\city{City}\country{Country}}
\begin{document}
${abstract}
\maketitle`, 'ACM-Reference-Format']
  if (v.layout === 'ieee') return [raw`\documentclass[${v.kind}]{IEEEtran}
${packages}
\usepackage{cite}
\usepackage{hyperref}
${title}
\begin{document}
\maketitle
${abstract}`, 'IEEEtran']
  if (v.layout === 'elsevier') return [raw`\documentclass[preprint,12pt]{elsarticle}
${packages}
\usepackage{hyperref}
\begin{document}
\begin{frontmatter}
${title}
${abstract}
\end{frontmatter}`, 'elsarticle-num']
  if (v.layout === 'acl') return [raw`\documentclass[11pt]{article}
\usepackage[review]{acl}
\usepackage[T1]{fontenc}
\usepackage{times}
\usepackage{latexsym}
\usepackage{microtype}
${packages}
${title}
\begin{document}
\maketitle
${abstract}`, '']
  if (v.layout === 'lncs') return [raw`\documentclass[runningheads]{llncs}
\usepackage[T1]{fontenc}
${packages}
${title}
\titlerunning{Short Title}
\authorrunning{Anonymous Authors}
\institute{Anonymous Institution}
\begin{document}
\maketitle
${abstract}`, 'splncs04']
  const journal = v.kind === 'journal'
  return [raw`\documentclass[${journal ? '12pt' : '10pt,twocolumn'}]{article}
\usepackage[margin=1in]{geometry}
${packages}
\usepackage[${journal ? 'round,authoryear' : 'numbers,sort&compress'}]{natbib}
\usepackage{hyperref}
${title}
\date{}
\begin{document}
\maketitle
${abstract}`, journal ? 'plainnat' : 'unsrtnat']
}

export function draftFiles(v: DraftVenue): Record<string, string> {
  const [method, findings, guidance] = fields[v.field] ?? fields.Multidisciplinary
  const [preamble, style] = front(v)
  const journal = v.kind === 'journal'
  const sections = [
    'Introduction', 'Related Work', method, findings,
    ...(journal ? ['Discussion'] : []), 'Limitations', 'Conclusion',
    ...(journal ? ['Data Availability', 'Declarations'] : v.layout === 'acl' ? ['Ethical Considerations'] : [])
  ]
  const body = sections.map(name => {
    const marker = '%%%%%%%%% ' + name.toUpperCase() + ' %%%%%%%%%'
    const star = ['Data Availability', 'Declarations', 'Ethical Considerations'].includes(name) || (v.layout === 'acl' && name === 'Limitations')
    return raw`\section${star ? '*' : ''}{${name}}
${marker}
${name} here.
${marker}`
  }).join('\n\n')
  const tex = raw`% Paper Orchestrator draft for ${v.name.replace(/[^ -~]/g, ' ')}
${preamble}

${body}

%%%%%%%%% REFERENCES %%%%%%%%%
${style ? raw`\bibliographystyle{${style}}` : '% acl.sty sets the bibliography style.'}
\bibliography{references}
%%%%%%%%% REFERENCES %%%%%%%%%
\end{document}
`
  const source = v.url || 'https://openalex.org/' + v.id
  const guidelines = `# ${v.name}

This is a ${labels[v.layout]} working draft for a ${v.kind}. Check the current call or author kit for final style, anonymity, length, disclosures and AI policy. Do not invent a page limit, deadline or submission requirement.

## Audience
Write for ${v.field}${v.subfield ? ' readers working in ' + v.subfield : ''}. ${v.note || ''}
${v.topic ? 'One topic in the bibliographic index is ' + v.topic + '. Use it only if relevant to the supplied research. The actual study determines the scope.' : ''}

## Evidence and structure
Keep the section order in template.tex. ${guidance}
${journal ? 'Explain how the results support each conclusion. State data access, funding, competing interests and approvals only when documented. Flag missing details for the author.' : 'Lead with the contribution, compare close alternatives, document limitations and keep the main evidence in the paper.'}
Use the supplied bibliography and real citation keys. Preserve the LaTeX preamble, bibliography commands and anonymous author block until the author confirms submission requirements.

Venue record or organizer: ${source}
`
  return {
    'template.tex': tex, 'references.bib': '% Filled by the literature agent.\n', 'guidelines.md': guidelines,
    'template.json': JSON.stringify({ ...v, draft: true, summary: draftInfo(v).summary }, null, 2),
    'SOURCE.md': `# ${v.name}\n\n${source}\n\n${v.url ? 'Venue reference' : 'Venue metadata from OpenAlex (CC0)'}. The draft outline and writing guidance are from Paper Orchestrator. Check the current venue instructions before submitting.\n`
  }
}

export async function writeDraft(v: DraftVenue, dir: string, root: string): Promise<string> {
  await fs.mkdir(dir, { recursive: true })
  for (const [name, text] of Object.entries(draftFiles(v))) await fs.writeFile(join(dir, name), text, 'utf8')
  if (v.layout === 'acl') {
    for (const file of ['acl.sty', 'acl_natbib.bst', 'SOURCE.md']) {
      await fs.copyFile(join(root, 'acl2027', file), join(dir, file === 'SOURCE.md' ? 'ACL-SOURCE.md' : file))
    }
  }
  return dir
}
