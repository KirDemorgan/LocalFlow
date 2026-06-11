import { EventEmitter } from 'events'
import { uIOhook, UiohookKey } from 'uiohook-napi'

const HOLD_THRESHOLD_MS = 300

type RecState = 'idle' | 'held' | 'toggle_recording'

export interface HotkeyEvents {
  start: () => void
  stop: () => void
  cancel: () => void
}

export declare interface HotkeyService {
  on<E extends keyof HotkeyEvents>(event: E, listener: HotkeyEvents[E]): this
  emit<E extends keyof HotkeyEvents>(event: E, ...args: Parameters<HotkeyEvents[E]>): boolean
}

export class HotkeyService extends EventEmitter {
  private state: RecState = 'idle'
  // TODO: до M4 (настройки) хоткей задаётся здесь. F9 — временно для теста,
  // у пользователя нет правого Ctrl.
  private keycode: number = UiohookKey.F9
  private pressedAt = 0
  private paused = false

  start(): void {
    uIOhook.on('keydown', (e) => {
      if (this.paused) return
      if (e.keycode === this.keycode) this.onKeyDown()
      else if (e.keycode === UiohookKey.Escape) this.onEscape()
    })
    uIOhook.on('keyup', (e) => {
      if (!this.paused && e.keycode === this.keycode) this.onKeyUp()
    })
    uIOhook.start()
  }

  setKeycode(keycode: number): void {
    this.keycode = keycode
  }

  setPaused(paused: boolean): void {
    this.paused = paused
  }

  /** Engine finished (result or error) — back to idle. */
  reset(): void {
    this.state = 'idle'
  }

  // Recording starts on keydown immediately — no first-syllable loss and no
  // visible delay. Release timing only decides how it stops: a short tap
  // keeps recording until the next tap (toggle), a long hold stops on keyup.
  private onKeyDown(): void {
    if (this.state === 'idle') {
      this.state = 'held'
      this.pressedAt = Date.now()
      this.emit('start')
    } else if (this.state === 'toggle_recording') {
      this.state = 'idle'
      this.emit('stop')
    }
    // 'held': OS key repeat, ignore
  }

  private onKeyUp(): void {
    if (this.state !== 'held') return
    if (Date.now() - this.pressedAt < HOLD_THRESHOLD_MS) {
      this.state = 'toggle_recording'
    } else {
      this.state = 'idle'
      this.emit('stop')
    }
  }

  private onEscape(): void {
    if (this.state === 'held' || this.state === 'toggle_recording') {
      this.state = 'idle'
      this.emit('cancel')
    }
  }

  stop(): void {
    uIOhook.stop()
  }
}
