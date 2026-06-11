import { EventEmitter } from 'events'
import { uIOhook, UiohookKey } from 'uiohook-napi'

const HOLD_THRESHOLD_MS = 300

type RecState = 'idle' | 'pressed' | 'hold_recording' | 'toggle_recording'

export interface HotkeyEvents {
  start: (mode: 'hold' | 'toggle') => void
  stop: () => void
  cancel: () => void
}

export declare interface HotkeyService {
  on<E extends keyof HotkeyEvents>(event: E, listener: HotkeyEvents[E]): this
  emit<E extends keyof HotkeyEvents>(event: E, ...args: Parameters<HotkeyEvents[E]>): boolean
}

export class HotkeyService extends EventEmitter {
  private state: RecState = 'idle'
  private keycode: number = UiohookKey.CtrlRight
  private holdTimer: NodeJS.Timeout | null = null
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
    this.clearHoldTimer()
  }

  private onKeyDown(): void {
    if (this.state === 'idle') {
      this.state = 'pressed'
      this.holdTimer = setTimeout(() => {
        if (this.state === 'pressed') {
          this.state = 'hold_recording'
          this.emit('start', 'hold')
        }
      }, HOLD_THRESHOLD_MS)
    } else if (this.state === 'toggle_recording') {
      this.state = 'idle'
      this.emit('stop')
    }
  }

  private onKeyUp(): void {
    switch (this.state) {
      case 'pressed':
        this.clearHoldTimer()
        this.state = 'toggle_recording'
        this.emit('start', 'toggle')
        break
      case 'hold_recording':
        this.state = 'idle'
        this.emit('stop')
        break
    }
  }

  private onEscape(): void {
    if (this.state === 'hold_recording' || this.state === 'toggle_recording') {
      this.state = 'idle'
      this.clearHoldTimer()
      this.emit('cancel')
    }
  }

  private clearHoldTimer(): void {
    if (this.holdTimer) clearTimeout(this.holdTimer)
    this.holdTimer = null
  }

  stop(): void {
    uIOhook.stop()
  }
}
