import { clipboard } from 'electron'
import koffi from 'koffi'
import type { TextInserter } from './types'

const CLIPBOARD_RESTORE_DELAY_MS = 300
const VK_CONTROL = 0x11
const VK_V = 0x56
const KEYEVENTF_KEYUP = 0x0002
const INPUT_KEYBOARD = 1

const user32 = koffi.load('user32.dll')
const kernel32 = koffi.load('kernel32.dll')

const KEYBDINPUT = koffi.struct('KEYBDINPUT', {
  wVk: 'uint16',
  wScan: 'uint16',
  dwFlags: 'uint32',
  time: 'uint32',
  dwExtraInfo: 'uintptr_t'
})

// On x64 sizeof(INPUT) must be 40: type(4) + pad(4) + union(32, sized by
// MOUSEINPUT). KEYBDINPUT is only 24, so 8 trailing bytes pad the union.
const INPUT = koffi.struct('INPUT', {
  type: 'uint32',
  _pad: 'uint32',
  ki: KEYBDINPUT,
  _unionPad: 'uint64'
})

const SendInput = user32.func('uint32 SendInput(uint32 cInputs, INPUT *pInputs, int cbSize)')
const GetForegroundWindow = user32.func('intptr_t GetForegroundWindow()')
const GetWindowThreadProcessId = user32.func(
  'uint32 GetWindowThreadProcessId(intptr_t hWnd, _Out_ uint32 *lpdwProcessId)'
)
const OpenProcess = kernel32.func('intptr_t OpenProcess(uint32 access, bool inherit, uint32 pid)')
const CloseHandle = kernel32.func('bool CloseHandle(intptr_t handle)')
const QueryFullProcessImageNameW = kernel32.func(
  'bool QueryFullProcessImageNameW(intptr_t hProcess, uint32 dwFlags, _Out_ char16_t *lpExeName, _Inout_ uint32 *lpdwSize)'
)
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000

function keyEvent(vk: number, up: boolean): object {
  return {
    type: INPUT_KEYBOARD,
    _pad: 0,
    ki: { wVk: vk, wScan: 0, dwFlags: up ? KEYEVENTF_KEYUP : 0, time: 0, dwExtraInfo: 0 },
    _unionPad: 0
  }
}

function sendCtrlV(): void {
  const inputs = [
    keyEvent(VK_CONTROL, false),
    keyEvent(VK_V, false),
    keyEvent(VK_V, true),
    keyEvent(VK_CONTROL, true)
  ]
  const sent = SendInput(inputs.length, inputs, koffi.sizeof(INPUT))
  if (sent !== inputs.length) {
    throw new Error(`SendInput injected ${sent}/${inputs.length} events`)
  }
}

export class Win32Inserter implements TextInserter {
  restoreClipboard = true

  async insert(text: string): Promise<void> {
    const previous = this.restoreClipboard ? clipboard.readText() : null
    clipboard.writeText(text)
    await sleep(50)
    sendCtrlV()
    if (previous !== null) {
      await sleep(CLIPBOARD_RESTORE_DELAY_MS)
      clipboard.writeText(previous)
    }
  }

  getActiveAppName(): string | null {
    try {
      const hwnd = GetForegroundWindow()
      if (!hwnd) return null
      const pidOut = [0]
      GetWindowThreadProcessId(hwnd, pidOut)
      const pid = pidOut[0]
      if (!pid) return null
      const hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
      if (!hProc) return null
      try {
        const buf = ['\0'.repeat(1024)]
        const size = [1024]
        if (!QueryFullProcessImageNameW(hProc, 0, buf, size)) return null
        const path = buf[0]
        return path.split('\\').pop() ?? null
      } finally {
        CloseHandle(hProc)
      }
    } catch (err) {
      console.warn('[inserter] getActiveAppName failed', err)
      return null
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}
