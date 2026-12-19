import type { ScholarPaper } from '../scholar'

export interface IndexOptions {
  limit: number
  signal: AbortSignal
  openAccessOnly?: boolean
  fromYear?: number
  cutoff?: string
}

export interface PaperIndex {
  id: string
  name: string
  search(query: string, options: IndexOptions): Promise<ScholarPaper[]>
}
