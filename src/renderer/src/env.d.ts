/// <reference types="react" />
import type { PaperApi } from '../../shared/ipc'

declare global {
  interface Window {
    api: PaperApi
  }
}

export {}
