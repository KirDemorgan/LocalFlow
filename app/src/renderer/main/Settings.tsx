import React, { useEffect, useState } from 'react'

interface AppConfig {
  hotkeyKeycode: number
  hotkeyLabel: string
  soundsEnabled: boolean
  restoreClipboard: boolean
  removeFillers: boolean
  language: 'auto' | 'ru' | 'en'
}

export function Settings(): React.JSX.Element {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [capturing, setCapturing] = useState(false)

  useEffect(() => {
    void window.localflow.getSettings().then((c) => setConfig(c as AppConfig))
  }, [])

  if (!config) return <span style={{ color: '#9b96b8' }}>Загрузка…</span>

  const update = (partial: Partial<AppConfig>): void => {
    void window.localflow
      .setSettings(partial)
      .then((c) => setConfig(c as AppConfig))
  }

  const captureHotkey = async (): Promise<void> => {
    setCapturing(true)
    const result = (await window.localflow.captureHotkey()) as {
      keycode: number
      label: string
    } | null
    setCapturing(false)
    if (result) setConfig({ ...config, hotkeyKeycode: result.keycode, hotkeyLabel: result.label })
  }

  return (
    <div>
      <div style={card}>
        <h3 style={h3}>Хоткей диктовки</h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <kbd style={kbd}>{capturing ? 'нажми клавишу…' : config.hotkeyLabel}</kbd>
          <button style={btn} onClick={() => void captureHotkey()} disabled={capturing}>
            Изменить
          </button>
          <span style={hint}>Esc — отмена выбора</span>
        </div>
      </div>

      <div style={card}>
        <h3 style={h3}>Распознавание</h3>
        <label style={rowLabel}>
          Язык диктовки
          <select
            style={select}
            value={config.language}
            onChange={(e) => update({ language: e.target.value as AppConfig['language'] })}
          >
            <option value="auto">авто (ru/en)</option>
            <option value="ru">русский</option>
            <option value="en">английский</option>
          </select>
        </label>
      </div>

      <div style={card}>
        <h3 style={h3}>Форматирование</h3>
        <Toggle
          label="Удалять слова-паразиты и самоисправления"
          checked={config.removeFillers}
          onChange={(v) => update({ removeFillers: v })}
        />
      </div>

      <div style={card}>
        <h3 style={h3}>Система</h3>
        <Toggle
          label="Звуковые сигналы записи"
          checked={config.soundsEnabled}
          onChange={(v) => update({ soundsEnabled: v })}
        />
        <Toggle
          label="Восстанавливать буфер обмена после вставки"
          checked={config.restoreClipboard}
          onChange={(v) => update({ restoreClipboard: v })}
        />
      </div>
    </div>
  )
}

function Toggle({
  label,
  checked,
  onChange
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}): React.JSX.Element {
  return (
    <label style={{ ...rowLabel, cursor: 'pointer' }}>
      {label}
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

const card: React.CSSProperties = {
  background: '#1c1930',
  border: '1px solid #2a2740',
  borderRadius: 12,
  padding: '16px 20px',
  marginBottom: 16
}
const h3: React.CSSProperties = { margin: '0 0 12px', fontSize: 14, color: '#c9c4e4' }
const kbd: React.CSSProperties = {
  background: '#2a2740',
  borderRadius: 6,
  padding: '6px 14px',
  fontSize: 14,
  minWidth: 60,
  textAlign: 'center'
}
const btn: React.CSSProperties = {
  background: '#2a2740',
  color: '#eceaf5',
  border: 'none',
  borderRadius: 8,
  padding: '8px 14px',
  fontSize: 13,
  cursor: 'pointer'
}
const hint: React.CSSProperties = { color: '#9b96b8', fontSize: 12 }
const rowLabel: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '8px 0',
  fontSize: 14
}
const select: React.CSSProperties = {
  background: '#2a2740',
  color: '#eceaf5',
  border: 'none',
  borderRadius: 8,
  padding: '6px 10px',
  fontSize: 13
}
