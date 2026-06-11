import { Tray, Menu, nativeImage, app } from 'electron'
import { APP_NAME } from '../shared/branding'

export type TrayState = 'idle' | 'recording' | 'processing' | 'error'

const COLORS: Record<TrayState, [number, number, number]> = {
  idle: [124, 92, 255],
  recording: [232, 65, 66],
  processing: [240, 165, 0],
  error: [128, 128, 128]
}

function circleIcon(rgb: [number, number, number]): Electron.NativeImage {
  const size = 16
  const buf = Buffer.alloc(size * size * 4)
  const cx = size / 2 - 0.5
  const cy = size / 2 - 0.5
  const r = 6
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2)
      const alpha = d <= r - 0.5 ? 255 : d >= r + 0.5 ? 0 : Math.round(255 * (r + 0.5 - d))
      const i = (y * size + x) * 4
      buf[i] = rgb[2] // BGRA
      buf[i + 1] = rgb[1]
      buf[i + 2] = rgb[0]
      buf[i + 3] = alpha
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size })
}

export class TrayController {
  private tray: Tray
  private icons: Record<TrayState, Electron.NativeImage>

  constructor(callbacks: {
    onOpen: () => void
    onTogglePause: (paused: boolean) => void
  }) {
    this.icons = Object.fromEntries(
      Object.entries(COLORS).map(([state, rgb]) => [state, circleIcon(rgb as never)])
    ) as Record<TrayState, Electron.NativeImage>

    this.tray = new Tray(this.icons.idle)
    this.tray.setToolTip(APP_NAME)
    const menu = Menu.buildFromTemplate([
      { label: `Open ${APP_NAME}`, click: callbacks.onOpen },
      {
        label: 'Pause hotkeys',
        type: 'checkbox',
        checked: false,
        click: (item) => callbacks.onTogglePause(item.checked)
      },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() }
    ])
    this.tray.setContextMenu(menu)
    this.tray.on('double-click', callbacks.onOpen)
  }

  setState(state: TrayState): void {
    this.tray.setImage(this.icons[state])
    this.tray.setToolTip(`${APP_NAME} — ${state}`)
  }
}
