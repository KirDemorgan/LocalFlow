import { BrowserWindow, screen, shell } from 'electron'
import { join } from 'path'
import { is } from './env'

const OVERLAY_WIDTH = 360
const OVERLAY_HEIGHT = 80
const OVERLAY_MARGIN_BOTTOM = 24

function rendererUrl(page: 'overlay' | 'main'): { url?: string; file?: string } {
  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    return { url: `${process.env.ELECTRON_RENDERER_URL}/${page}/index.html` }
  }
  return { file: join(__dirname, `../renderer/${page}/index.html`) }
}

function load(win: BrowserWindow, page: 'overlay' | 'main'): void {
  const target = rendererUrl(page)
  if (target.url) {
    // In dev mode electron can start before the vite server accepts
    // connections; retry instead of leaving a blank window.
    let attempts = 0
    win.webContents.on('did-fail-load', () => {
      if (target.url && attempts < 20 && !win.isDestroyed()) {
        attempts += 1
        setTimeout(() => void win.loadURL(target.url as string), 500)
      }
    })
    void win.loadURL(target.url)
  } else if (target.file) {
    void win.loadFile(target.file)
  }
}

export function createOverlayWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    focusable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setIgnoreMouseEvents(true)
  load(win, 'overlay')
  return win
}

export function positionOverlay(win: BrowserWindow): void {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const { x, y, width, height } = display.workArea
  win.setBounds({
    x: Math.round(x + (width - OVERLAY_WIDTH) / 2),
    y: Math.round(y + height - OVERLAY_HEIGHT - OVERLAY_MARGIN_BOTTOM),
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT
  })
}

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 960,
    height: 640,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.on('close', (e) => {
    // Keep running in tray; real quit goes through app.quit()
    if (!globalThis.localflowQuitting) {
      e.preventDefault()
      win.hide()
    }
  })
  load(win, 'main')
  return win
}

declare global {
  // eslint-disable-next-line no-var
  var localflowQuitting: boolean
}
