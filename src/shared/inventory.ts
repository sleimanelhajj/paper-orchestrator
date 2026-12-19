import type { Passage } from './research'
import type { ProviderId } from './ipc'
export const inventoryKinds = {
  encoder: 'Encoders', dataset: 'Datasets', model: 'Models', method: 'Methods',
  metric: 'Metrics', software: 'Software', task: 'Tasks', hardware: 'Hardware', other: 'Other resources'
} as const
export type InventoryKind = keyof typeof inventoryKinds
export interface InventoryItem {
  kind: InventoryKind
  name: string
  canonical: string
  role: 'used' | 'trained' | 'tested' | 'baseline' | 'introduced'
  evidence: Passage[]
  confidence: 'high' | 'medium'
}
export interface PaperInventory {
  articleId: string
  status: 'full' | 'partial' | 'abstract' | 'unavailable'
  readPages: number
  totalPages: number
  items: InventoryItem[]
  warnings?: string[]
  updatedAt?: number
}
export interface InventoryStatus {
  projectId: string
  running: boolean
  total: number
  completed: number
  reused: number
  errors: { articleId: string; message: string }[]
  cancelled?: boolean
}
export interface InventoryApi {
  automatic(): Promise<AutomaticStatus>
  setAutomatic(enabled:boolean): Promise<void>
  list(projectId: string): Promise<PaperInventory[]>
  status(projectId: string): Promise<InventoryStatus | null>
  start(projectId: string, ids: string[], provider: ProviderId, force?: boolean): Promise<InventoryStatus>
  cancel(projectId: string): Promise<void>
  exportCsv(projectId: string, ids?: string[]): Promise<string | null>
  onChange(listener: (status: InventoryStatus) => void): () => void
}
export interface AutomaticStatus {
  enabled: boolean
  pending: number
  failed: number
  failedIds: string[]
  running: boolean
  message?: string
}
