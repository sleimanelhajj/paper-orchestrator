/** Public keyword search targets. The last three preprint filters share Europe PMC. */
export const INDEX_GROUPS = [
  { name: 'Multidisciplinary', items: {
    s2: 'Semantic Scholar', openalex: 'OpenAlex', crossref: 'Crossref', datacite: 'DataCite',
    openaire: 'OpenAIRE', doaj: 'DOAJ'
  } },
  { name: 'Preprints and repositories', items: {
    arxiv: 'arXiv', biorxiv: 'bioRxiv', medrxiv: 'medRxiv', preprints: 'Other preprints', openreview: 'OpenReview', hal: 'HAL'
  } },
  { name: 'Health and education', items: {
    pubmed: 'PubMed', europepmc: 'Europe PMC', plos: 'PLOS', eric: 'ERIC'
  } },
  { name: 'Computing, physics and engineering', items: {
    dblp: 'dblp', inspire: 'INSPIRE HEP', osti: 'OSTI.GOV', nasa: 'NASA NTRS'
  } }
] as const
export const INDEX_NAMES: Record<string, string> = Object.assign({}, ...INDEX_GROUPS.map(g => g.items))
export const INDEX_IDS = Object.keys(INDEX_NAMES)

export function selectedIndexes(ids?: string[]): string[] {
  if (ids === undefined) return INDEX_IDS.slice()
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string' || !INDEX_IDS.includes(id))) {
    throw new Error('Choose at least one available search source.')
  }
  return [...new Set(ids)]
}
