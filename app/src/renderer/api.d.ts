import type { LocalFlowApi } from '../preload/index'

declare global {
  interface Window {
    localflow: LocalFlowApi
  }
}

export {}
