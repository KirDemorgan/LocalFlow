import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { z } from 'zod'
import { UiohookKey } from 'uiohook-napi'

export const AppConfigSchema = z.object({
  hotkeyKeycode: z.number().default(UiohookKey.F9),
  hotkeyLabel: z.string().default('F9'),
  soundsEnabled: z.boolean().default(true),
  restoreClipboard: z.boolean().default(true),
  removeFillers: z.boolean().default(true),
  language: z.enum(['auto', 'ru', 'en']).default('auto'),
  onboardingDone: z.boolean().default(false)
})
export type AppConfig = z.infer<typeof AppConfigSchema>

function configPath(): string {
  return join(app.getPath('userData'), 'config.json')
}

export function loadConfig(): AppConfig {
  try {
    if (existsSync(configPath())) {
      return AppConfigSchema.parse(JSON.parse(readFileSync(configPath(), 'utf-8')))
    }
  } catch (err) {
    console.warn('[config] failed to load, using defaults', err)
  }
  return AppConfigSchema.parse({})
}

export function saveConfig(config: AppConfig): void {
  writeFileSync(configPath(), JSON.stringify(config, null, 2), 'utf-8')
}

export function keycodeLabel(keycode: number): string {
  const entry = Object.entries(UiohookKey).find(([, v]) => v === keycode)
  return entry ? entry[0] : `key ${keycode}`
}
