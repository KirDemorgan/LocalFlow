import { spawn, ChildProcess } from 'child_process'
import { randomBytes } from 'crypto'
import { createServer } from 'net'
import { EventEmitter } from 'events'
import { app } from 'electron'
import { join } from 'path'
import { existsSync } from 'fs'
import WebSocket from 'ws'
import {
  MessageSchema,
  EngineStatusSchema,
  DictationResultSchema,
  DictationErrorSchema,
  AudioLevelSchema,
  ModelListSchema,
  DownloadProgressSchema,
  ModelErrorSchema,
  wireMsg,
  type EngineStatus,
  type DictationResult,
  type DictationError,
  type ModelInfo,
  type DownloadProgress,
  type ModelError
} from '../shared/protocol'

const PING_INTERVAL_MS = 5_000
const PING_TIMEOUT_MS = 15_000
const RECONNECT_DELAY_MS = 1_000

export interface SidecarEvents {
  status: (status: EngineStatus) => void
  result: (result: DictationResult) => void
  error: (error: DictationError) => void
  level: (rms: number) => void
  modelList: (models: ModelInfo[]) => void
  downloadProgress: (progress: DownloadProgress) => void
  modelError: (error: ModelError) => void
  dictionaryList: (terms: unknown[]) => void
  connected: () => void
  disconnected: () => void
}

export declare interface Sidecar {
  on<E extends keyof SidecarEvents>(event: E, listener: SidecarEvents[E]): this
  emit<E extends keyof SidecarEvents>(event: E, ...args: Parameters<SidecarEvents[E]>): boolean
}

export class Sidecar extends EventEmitter {
  private proc: ChildProcess | null = null
  private ws: WebSocket | null = null
  private port = 0
  private token = ''
  private lastPong = 0
  private pingTimer: NodeJS.Timeout | null = null
  private stopped = false
  private nextRequestId = 1
  private pending = new Map<string, (payload: Record<string, unknown>) => void>()

  async start(): Promise<void> {
    this.stopped = false
    this.port = await findFreePort()
    this.token = randomBytes(16).toString('hex')
    this.spawnProcess()
    await this.connectWithRetry()
    this.startPing()
  }

  private spawnProcess(): void {
    const { command, args, cwd } = resolveEngineCommand()
    this.proc = spawn(command, [...args, '--port', String(this.port), '--token', this.token], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    this.proc.stdout?.on('data', (d) => console.log('[engine]', String(d).trimEnd()))
    this.proc.stderr?.on('data', (d) => console.log('[engine]', String(d).trimEnd()))
    this.proc.on('exit', (code) => {
      console.log(`[sidecar] engine exited with code ${code}`)
      this.proc = null
      if (!this.stopped) this.restart()
    })
  }

  private async connectWithRetry(): Promise<void> {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (this.stopped) return
      try {
        await this.connectOnce()
        this.emit('connected')
        return
      } catch {
        await sleep(RECONNECT_DELAY_MS)
      }
    }
    throw new Error('sidecar: failed to connect after 60 attempts')
  }

  private connectOnce(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${this.port}`)
      ws.once('open', () => {
        ws.send(wireMsg('auth', { token: this.token }))
        this.ws = ws
        this.lastPong = Date.now()
        ws.on('message', (data) => this.handleMessage(String(data)))
        ws.on('close', () => {
          if (this.ws === ws) {
            this.ws = null
            this.emit('disconnected')
            if (!this.stopped) void this.connectWithRetry()
          }
        })
        resolve()
      })
      ws.once('error', reject)
    })
  }

  private handleMessage(raw: string): void {
    const parsed = MessageSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) {
      console.warn('[sidecar] bad message', raw.slice(0, 200))
      return
    }
    const { type, id, payload } = parsed.data
    if (id && this.pending.has(id)) {
      this.pending.get(id)!(payload)
      this.pending.delete(id)
      return
    }
    switch (type) {
      case 'pong':
        this.lastPong = Date.now()
        break
      case 'model.list':
        this.emit('modelList', ModelListSchema.parse(payload).models)
        break
      case 'download.progress':
        this.emit('downloadProgress', DownloadProgressSchema.parse(payload))
        break
      case 'model.error':
        this.emit('modelError', ModelErrorSchema.parse(payload))
        break
      case 'dictionary.list':
        this.emit('dictionaryList', (payload.terms as unknown[]) ?? [])
        break
      case 'engine.status':
        this.emit('status', EngineStatusSchema.parse(payload))
        break
      case 'dictation.result':
        this.emit('result', DictationResultSchema.parse(payload))
        break
      case 'dictation.error':
        this.emit('error', DictationErrorSchema.parse(payload))
        break
      case 'audio.level':
        this.emit('level', AudioLevelSchema.parse(payload).rms)
        break
    }
  }

  private startPing(): void {
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(wireMsg('ping'))
        if (Date.now() - this.lastPong > PING_TIMEOUT_MS) {
          console.warn('[sidecar] ping timeout, restarting engine')
          this.restart()
        }
      }
    }, PING_INTERVAL_MS)
  }

  send(type: string, payload: object = {}): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(wireMsg(type, payload))
    } else {
      console.warn(`[sidecar] cannot send ${type}: not connected`)
    }
  }

  request(type: string, payload: object = {}, timeoutMs = 10_000): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      if (this.ws?.readyState !== WebSocket.OPEN) {
        reject(new Error(`sidecar not connected`))
        return
      }
      const id = String(this.nextRequestId++)
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`request ${type} timed out`))
      }, timeoutMs)
      this.pending.set(id, (response) => {
        clearTimeout(timer)
        resolve(response)
      })
      this.ws.send(wireMsg(type, payload, id))
    })
  }

  private restart(): void {
    this.killProcess()
    if (this.stopped) return
    this.spawnProcess()
    void this.connectWithRetry()
  }

  stop(): void {
    this.stopped = true
    if (this.pingTimer) clearInterval(this.pingTimer)
    this.ws?.close()
    this.killProcess()
  }

  private killProcess(): void {
    if (this.proc && !this.proc.killed) this.proc.kill()
    this.proc = null
    this.ws?.terminate()
    this.ws = null
  }
}

function resolveEngineCommand(): { command: string; args: string[]; cwd: string } {
  if (app.isPackaged) {
    const exeName = process.platform === 'win32' ? 'localflow-engine.exe' : 'localflow-engine'
    const exe = join(process.resourcesPath, 'engine', exeName)
    return { command: exe, args: [], cwd: join(process.resourcesPath, 'engine') }
  }
  const engineDir = join(app.getAppPath(), '..', 'engine')
  const venvPython = join(engineDir, '.venv', 'Scripts', 'python.exe')
  const python = existsSync(venvPython) ? venvPython : 'python'
  return { command: python, args: ['-m', 'localflow_engine.server'], cwd: engineDir }
}

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer()
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address()
      if (address && typeof address === 'object') {
        const port = address.port
        srv.close(() => resolve(port))
      } else {
        reject(new Error('no port'))
      }
    })
  })
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}
