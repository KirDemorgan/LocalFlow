import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'path'
import { mkdirSync } from 'fs'
import { Sidecar } from './sidecar'
import { HotkeyService } from './hotkeys'
import { TrayController } from './tray'
import { Win32Inserter } from './inserter/win32'
import { createMainWindow, createOverlayWindow, positionOverlay } from './windows'
import { loadConfig, saveConfig, keycodeLabel } from './config'

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  void bootstrap()
}

async function bootstrap(): Promise<void> {
  await app.whenReady()
  globalThis.localflowQuitting = false

  const sidecar = new Sidecar()
  const hotkeys = new HotkeyService()
  const inserter = new Win32Inserter()

  let config = loadConfig()

  const applyConfig = (): void => {
    hotkeys.setKeycode(config.hotkeyKeycode)
    inserter.restoreClipboard = config.restoreClipboard
    sidecar.send('config.update', {
      remove_fillers: config.removeFillers,
      language: config.language
    })
    sendToAll('app:config', config)
  }

  const overlay = createOverlayWindow()
  const mainWindow = createMainWindow()

  const tray = new TrayController({
    onOpen: () => {
      mainWindow.show()
      mainWindow.focus()
    },
    onTogglePause: (paused) => hotkeys.setPaused(paused)
  })

  const sendToAll = (channel: string, ...args: unknown[]): void => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send(channel, ...args)
    }
  }

  // The overlay window stays visible (transparent, click-through) the whole
  // time: showing a hidden window takes long enough to feel laggy.
  overlay.webContents.once('did-finish-load', () => {
    positionOverlay(overlay)
    overlay.showInactive()
  })

  let lastDictationApp: string | null = null

  hotkeys.on('start', () => {
    lastDictationApp = inserter.getActiveAppName()
    positionOverlay(overlay)
    sendToAll('overlay:state', 'recording')
    sidecar.send('recording.start')
    tray.setState('recording')
  })

  hotkeys.on('stop', () => {
    sendToAll('overlay:state', 'processing')
    sidecar.send('recording.stop')
    tray.setState('processing')
  })

  hotkeys.on('cancel', () => {
    sidecar.send('recording.cancel')
    sendToAll('overlay:state', 'hidden')
    tray.setState('idle')
  })

  sidecar.on('level', (rms) => {
    overlay.webContents.send('overlay:level', rms)
  })

  sidecar.on('result', (result) => {
    hotkeys.reset()
    sendToAll('overlay:state', 'hidden')
    tray.setState('idle')
    void inserter
      .insert(result.formatted)
      .then(() => {
        if (lastDictationApp) {
          sidecar.send('dictation.annotate', {
            dictation_id: result.dictation_id,
            app_name: lastDictationApp
          })
        }
      })
      .catch((err) => console.error('[inserter] failed', err))
    sendToAll('dictation:result', result)
  })

  sidecar.on('error', (error) => {
    hotkeys.reset()
    tray.setState('idle')
    if (error.code === 'too_short' || error.code === 'no_speech') {
      sendToAll('overlay:state', 'hidden')
    } else {
      sendToAll('overlay:state', 'error', error.message)
      setTimeout(() => sendToAll('overlay:state', 'hidden'), 3000)
    }
    sendToAll('dictation:error', error)
  })

  sidecar.on('status', (status) => {
    sendToAll('engine:status', status)
  })

  sidecar.on('modelList', (models) => sendToAll('models:list', models))
  sidecar.on('downloadProgress', (p) => sendToAll('models:progress', p))
  sidecar.on('modelError', (e) => sendToAll('models:error', e))

  sidecar.on('connected', () => applyConfig())

  ipcMain.handle('engine:requestStatus', () => sidecar.send('engine.status'))
  ipcMain.handle('settings:get', () => config)
  ipcMain.handle('settings:set', (_e, partial: Record<string, unknown>) => {
    config = { ...config, ...partial }
    saveConfig(config)
    applyConfig()
    return config
  })
  ipcMain.handle('settings:captureHotkey', async () => {
    const keycode = await hotkeys.captureNext()
    if (keycode === null) return null
    config = { ...config, hotkeyKeycode: keycode, hotkeyLabel: keycodeLabel(keycode) }
    saveConfig(config)
    applyConfig()
    return { keycode, label: config.hotkeyLabel }
  })
  ipcMain.handle('history:list', async (_e, query: string) => {
    const response = await sidecar.request('history.list', { query: query ?? '' })
    return response.dictations
  })
  ipcMain.on('history:delete', (_e, id: number) =>
    sidecar.send('history.delete', { dictation_id: id })
  )
  ipcMain.on('history:clear', () => sidecar.send('history.clear'))
  ipcMain.handle('stats:get', () => sidecar.request('stats.get'))
  ipcMain.handle('models:list', async () => {
    const response = await sidecar.request('model.list')
    return response.models
  })
  ipcMain.on('models:download', (_e, modelId: string) =>
    sidecar.send('model.download', { model_id: modelId })
  )
  ipcMain.on('models:activate', (_e, modelId: string) =>
    sidecar.send('model.activate', { model_id: modelId })
  )
  ipcMain.on('models:delete', (_e, modelId: string) =>
    sidecar.send('model.delete', { model_id: modelId })
  )
  ipcMain.on('models:cancelDownload', (_e, modelId: string) =>
    sidecar.send('model.download.cancel', { model_id: modelId })
  )
  ipcMain.on('models:deactivate', () => sidecar.send('model.deactivate'))
  ipcMain.handle('dict:list', async () => {
    const response = await sidecar.request('dictionary.list')
    return response.terms
  })
  ipcMain.on('dict:add', (_e, term: string) => sidecar.send('dictionary.add', { term }))
  ipcMain.on('dict:remove', (_e, term: string) => sidecar.send('dictionary.remove', { term }))
  sidecar.on('dictionaryList', (terms) => sendToAll('dict:list', terms))
  ipcMain.on('models:openFolder', () => {
    // Must match models_dir() in engine/localflow_engine/config.py
    const dir = join(app.getPath('appData'), 'LocalFlow', 'models')
    mkdirSync(dir, { recursive: true })
    void shell.openPath(dir)
  })

  app.on('before-quit', () => {
    globalThis.localflowQuitting = true
    hotkeys.stop()
    sidecar.stop()
  })
  app.on('window-all-closed', () => {
    // Tray app: windows close but the app keeps running.
  })

  if (!config.onboardingDone) {
    mainWindow.webContents.once('did-finish-load', () => mainWindow.show())
  }

  hotkeys.start()
  try {
    await sidecar.start()
  } catch (err) {
    console.error('[main] sidecar failed to start', err)
    tray.setState('error')
  }
}
