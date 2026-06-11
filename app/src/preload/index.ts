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
  requestEngineStatus: () => ipcRenderer.invoke('engine:requestStatus'),
  listModels: (): Promise<unknown[]> => ipcRenderer.invoke('models:list'),
  downloadModel: (id: string) => ipcRenderer.send('models:download', id),
  activateModel: (id: string) => ipcRenderer.send('models:activate', id),
  deleteModel: (id: string) => ipcRenderer.send('models:delete', id),
  cancelDownload: (id: string) => ipcRenderer.send('models:cancelDownload', id),
  deactivateFormatter: () => ipcRenderer.send('models:deactivate'),
  openModelsFolder: () => ipcRenderer.send('models:openFolder'),
  listDictionary: (): Promise<unknown[]> => ipcRenderer.invoke('dict:list'),
  addTerm: (term: string) => ipcRenderer.send('dict:add', term),
  removeTerm: (term: string) => ipcRenderer.send('dict:remove', term),
  onDictionaryList: (cb: (terms: unknown[]) => void) => {
    ipcRenderer.on('dict:list', (_e, terms: unknown[]) => cb(terms))
  },
  getSettings: (): Promise<unknown> => ipcRenderer.invoke('settings:get'),
  setSettings: (partial: object): Promise<unknown> => ipcRenderer.invoke('settings:set', partial),
  captureHotkey: (): Promise<unknown> => ipcRenderer.invoke('settings:captureHotkey'),
  onAppConfig: (cb: (config: unknown) => void) => {
    ipcRenderer.on('app:config', (_e, config: unknown) => cb(config))
  },
  listHistory: (query: string): Promise<unknown[]> => ipcRenderer.invoke('history:list', query),
  deleteDictation: (id: number) => ipcRenderer.send('history:delete', id),
  clearHistory: () => ipcRenderer.send('history:clear'),
  getStats: (): Promise<unknown> => ipcRenderer.invoke('stats:get'),
  onModelList: (cb: (models: unknown[]) => void) => {
    ipcRenderer.on('models:list', (_e, models: unknown[]) => cb(models))
  },
  onDownloadProgress: (cb: (progress: unknown) => void) => {
    ipcRenderer.on('models:progress', (_e, p: unknown) => cb(p))
  },
  onModelError: (cb: (error: unknown) => void) => {
    ipcRenderer.on('models:error', (_e, err: unknown) => cb(err))
  }
}

contextBridge.exposeInMainWorld('localflow', api)

export type LocalFlowApi = typeof api
