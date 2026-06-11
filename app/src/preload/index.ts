import { contextBridge, ipcRenderer } from 'electron'

const api = {
  onOverlayState: (cb: (state: string, message?: string) => void) => {
    ipcRenderer.on('overlay:state', (_e, state: string, message?: string) => cb(state, message))
  },
  onAudioLevel: (cb: (rms: number) => void) => {
    ipcRenderer.on('overlay:level', (_e, rms: number) => cb(rms))
  },
  onDictationResult: (cb: (result: unknown) => void) => {
    ipcRenderer.on('dictation:result', (_e, result: unknown) => cb(result))
  },
  onDictationError: (cb: (error: unknown) => void) => {
    ipcRenderer.on('dictation:error', (_e, error: unknown) => cb(error))
  },
  onEngineStatus: (cb: (status: unknown) => void) => {
    ipcRenderer.on('engine:status', (_e, status: unknown) => cb(status))
  },
  requestEngineStatus: () => ipcRenderer.invoke('engine:requestStatus')
}

contextBridge.exposeInMainWorld('localflow', api)

export type LocalFlowApi = typeof api
