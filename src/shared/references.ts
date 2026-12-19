export interface ReferenceDetails {
  id: string
  collections: string[]
  tags: string[]
  key?: string
  type?: 'article' | 'inproceedings' | 'book' | 'incollection' | 'misc'
  url?: string
  publisher?: string
  volume?: string
  number?: string
  pages?: string
  isbn?: string
  issn?: string
}
export type LabelKind = 'collections' | 'tags'
export interface LabelChange {
  projectId: string
  ids: string[]
  kind: LabelKind
  value: string
  remove: boolean
}
export const exportFormats = ['bib', 'ris', 'docx', 'xlsx', 'tex', 'md', 'pdf'] as const
export type ExportFormat = typeof exportFormats[number]
export type ExportContent = 'references' | 'notes' | 'matrix' | 'review'
export interface ExportRequest {
  projectId: string
  content: ExportContent
  format: ExportFormat
  ids?: string[]
  sourceId?: string
}
export interface ReferenceApi {
  list(projectId: string): Promise<ReferenceDetails[]>
  label(change: LabelChange): Promise<ReferenceDetails[]>
  importFile(projectId: string): Promise<{ details: ReferenceDetails[]; count: number; skipped: number } | null>
  exportFile(request: ExportRequest): Promise<string | null>
}
