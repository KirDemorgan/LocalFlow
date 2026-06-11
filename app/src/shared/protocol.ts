// Wire protocol Electron <-> sidecar. Mirror of engine/localflow_engine/protocol.py.
import { z } from 'zod'

export const MessageSchema = z.object({
  type: z.string(),
  id: z.string().nullish(),
  payload: z.record(z.unknown()).default({})
})
export type WireMessage = z.infer<typeof MessageSchema>

export const AudioLevelSchema = z.object({ rms: z.number() })

export const DictationResultSchema = z.object({
  dictation_id: z.number(),
  raw: z.string(),
  formatted: z.string(),
  language: z.string(),
  duration_sec: z.number(),
  asr_ms: z.number(),
  fmt_ms: z.number(),
  guard_fallback: z.boolean()
})
export type DictationResult = z.infer<typeof DictationResultSchema>

export const DictationErrorSchema = z.object({
  code: z.enum([
    'no_speech',
    'too_short',
    'asr_failed',
    'audio_device_failed',
    'model_not_loaded',
    'internal'
  ]),
  message: z.string()
})
export type DictationError = z.infer<typeof DictationErrorSchema>

export const EngineStatusSchema = z.object({
  device: z.enum(['cuda', 'cpu']),
  asr_model: z.string().nullable(),
  fmt_model: z.string().nullable(),
  state: z.enum(['loading', 'ready', 'recording', 'processing', 'error'])
})
export type EngineStatus = z.infer<typeof EngineStatusSchema>

export const ModelInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(['asr', 'formatter']),
  description: z.string(),
  languages: z.string(),
  size_bytes: z.number(),
  state: z.enum(['not_downloaded', 'downloading', 'downloaded', 'active'])
})
export type ModelInfo = z.infer<typeof ModelInfoSchema>

export const ModelListSchema = z.object({ models: z.array(ModelInfoSchema) })

export const DownloadProgressSchema = z.object({
  model_id: z.string(),
  percent: z.number(),
  bytes_done: z.number(),
  bytes_total: z.number()
})
export type DownloadProgress = z.infer<typeof DownloadProgressSchema>

export const ModelErrorSchema = z.object({
  model_id: z.string(),
  message: z.string()
})
export type ModelError = z.infer<typeof ModelErrorSchema>

export function wireMsg(type: string, payload: object = {}, id?: string): string {
  return JSON.stringify({ type, id, payload })
}
