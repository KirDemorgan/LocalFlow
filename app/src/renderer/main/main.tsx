import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Models } from './Models'
import { Dictionary } from './Dictionary'

interface EngineStatus {
  device: 'cuda' | 'cpu'
  asr_model: string | null
  fmt_model: string | null
  state: string
}

interface Dictation {
  formatted: string
  language: string
  duration_sec: number
  asr_ms: number
  fmt_ms: number
}

interface DictationError {
  code: string
  message: string
}

type Tab = 'home' | 'models' | 'dictionary'

function App(): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('home')
  const [status, setStatus] = useState<EngineStatus | null>(null)
  const [dictations, setDictations] = useState<Dictation[]>([])
  const [lastError, setLastError] = useState<DictationError | null>(null)

  useEffect(() => {
    window.localflow.onEngineStatus((s) => setStatus(s as EngineStatus))
    window.localflow.onDictationResult((r) => {
      const d = r as Dictation
      setLastError(null)
      setDictations((prev) => [d, ...prev].slice(0, 20))
    })
    window.localflow.onDictationError((raw) => {
      const e = raw as DictationError
      if (e.code !== 'too_short' && e.code !== 'no_speech') setLastError(e)
    })
    void window.localflow.requestEngineStatus()
  }, [])

  return (
    <div style={{ padding: 32, maxWidth: 760, margin: '0 auto' }}>
      <h1 style={{ fontSize: 22, marginBottom: 4 }}>LocalFlow</h1>
      <p style={{ color: '#9b96b8', marginTop: 0 }}>
        Зажми <kbd style={kbd}>F9</kbd> — говори — отпусти. Короткий тап включает
        длинную запись, повторный тап останавливает, <kbd style={kbd}>Esc</kbd> отменяет.
      </p>

      <div style={{ display: 'flex', gap: 4, marginBottom: 20 }}>
        <button style={tab === 'home' ? tabActive : tabBtn} onClick={() => setTab('home')}>
          Главная
        </button>
        <button style={tab === 'models' ? tabActive : tabBtn} onClick={() => setTab('models')}>
          Модели
        </button>
        <button
          style={tab === 'dictionary' ? tabActive : tabBtn}
          onClick={() => setTab('dictionary')}
        >
          Словарь
        </button>
      </div>

      {tab === 'models' && <Models />}
      {tab === 'dictionary' && <Dictionary />}

      {tab === 'home' && (
        <>
      <div style={card}>
        <h3 style={h3}>Движок</h3>
        {status ? (
          <div style={{ display: 'flex', gap: 24 }}>
            <Stat label="Состояние" value={status.state} />
            <Stat label="Устройство" value={status.device.toUpperCase()} />
            <Stat label="ASR" value={status.asr_model ?? '—'} />
            <Stat label="Форматтер" value={status.fmt_model ?? 'правила'} />
          </div>
        ) : (
          <span style={{ color: '#9b96b8' }}>Подключение к движку…</span>
        )}
      </div>

      {lastError && (
        <div style={{ ...card, borderColor: '#b3404a' }}>
          <h3 style={h3}>Ошибка</h3>
          <code>
            {lastError.code}: {lastError.message}
          </code>
        </div>
      )}

      <div style={card}>
        <h3 style={h3}>Диктовки этой сессии</h3>
        {dictations.length === 0 && <span style={{ color: '#9b96b8' }}>Пока пусто</span>}
        {dictations.map((d, i) => (
          <div key={i} style={{ padding: '10px 0', borderBottom: '1px solid #2a2740' }}>
            <div style={{ whiteSpace: 'pre-wrap' }}>{d.formatted}</div>
            <div style={{ color: '#9b96b8', fontSize: 12, marginTop: 4 }}>
              {d.language} · {d.duration_sec.toFixed(1)}с · ASR {d.asr_ms}мс · формат {d.fmt_ms}
              мс
            </div>
          </div>
        ))}
      </div>
        </>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div>
      <div style={{ color: '#9b96b8', fontSize: 12 }}>{label}</div>
      <div style={{ fontSize: 15, marginTop: 2 }}>{value}</div>
    </div>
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
  borderRadius: 4,
  padding: '1px 6px',
  fontSize: 12
}
const tabBtn: React.CSSProperties = {
  background: 'transparent',
  color: '#9b96b8',
  border: 'none',
  borderRadius: 8,
  padding: '8px 16px',
  fontSize: 14,
  cursor: 'pointer'
}
const tabActive: React.CSSProperties = {
  ...tabBtn,
  background: '#2a2740',
  color: '#eceaf5'
}

createRoot(document.getElementById('root')!).render(<App />)
