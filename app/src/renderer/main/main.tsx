import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Models } from './Models'
import { Dictionary } from './Dictionary'
import { History } from './History'
import { Settings } from './Settings'
import { Onboarding } from './Onboarding'

interface Stats {
  words_total: number
  words_today: number
  words_week: number
  avg_wpm: number
  dictations_total: number
  streak_days: number
}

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

type Tab = 'home' | 'history' | 'models' | 'dictionary' | 'settings'

function App(): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('home')
  const [status, setStatus] = useState<EngineStatus | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [hotkeyLabel, setHotkeyLabel] = useState('F9')
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(null)
  const [modelNames, setModelNames] = useState<Record<string, string>>({})
  const [dictations, setDictations] = useState<Dictation[]>([])
  const [lastError, setLastError] = useState<DictationError | null>(null)

  const refreshStats = (): void => {
    void window.localflow.getStats().then((s) => setStats(s as Stats))
  }

  useEffect(() => {
    window.localflow.onEngineStatus((s) => setStatus(s as EngineStatus))
    window.localflow.onDictationResult((r) => {
      const d = r as Dictation
      setLastError(null)
      setDictations((prev) => [d, ...prev].slice(0, 20))
      refreshStats()
    })
    window.localflow.onDictationError((raw) => {
      const e = raw as DictationError
      if (e.code !== 'too_short' && e.code !== 'no_speech') setLastError(e)
    })
    window.localflow.onAppConfig((c) => setHotkeyLabel((c as { hotkeyLabel: string }).hotkeyLabel))
    const namesFrom = (models: unknown[]): void =>
      setModelNames(
        Object.fromEntries(
          (models as { id: string; name: string }[]).map((m) => [m.id, m.name])
        )
      )
    window.localflow.onModelList(namesFrom)
    void window.localflow.listModels().then(namesFrom)
    void window.localflow.requestEngineStatus()
    void window.localflow.getSettings().then((raw) => {
      const c = raw as { hotkeyLabel: string; onboardingDone: boolean }
      setHotkeyLabel(c.hotkeyLabel)
      setOnboardingDone(c.onboardingDone)
    })
    refreshStats()
  }, [])

  if (onboardingDone === false) {
    return (
      <div style={{ padding: 32 }}>
        <Onboarding
          hotkeyLabel={hotkeyLabel}
          onDone={() => {
            void window.localflow.setSettings({ onboardingDone: true })
            setOnboardingDone(true)
          }}
        />
      </div>
    )
  }

  return (
    <div style={{ padding: 32, maxWidth: 760, margin: '0 auto' }}>
      <h1 style={{ fontSize: 22, marginBottom: 4 }}>LocalFlow</h1>
      <p style={{ color: '#9b96b8', marginTop: 0 }}>
        Зажми <kbd style={kbd}>{hotkeyLabel}</kbd> — говори — отпусти. Короткий тап включает
        длинную запись, повторный тап останавливает, <kbd style={kbd}>Esc</kbd> отменяет.
      </p>

      <div style={{ display: 'flex', gap: 4, marginBottom: 20 }}>
        {(
          [
            ['home', 'Главная'],
            ['history', 'История'],
            ['models', 'Модели'],
            ['dictionary', 'Словарь'],
            ['settings', 'Настройки']
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} style={tab === id ? tabActive : tabBtn} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'history' && <History />}
      {tab === 'models' && <Models />}
      {tab === 'dictionary' && <Dictionary />}
      {tab === 'settings' && <Settings />}

      {tab === 'home' && (
        <>
      {stats && stats.dictations_total > 0 && (
        <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
          <StatCard label="Слов сегодня" value={String(stats.words_today)} />
          <StatCard label="За неделю" value={String(stats.words_week)} />
          <StatCard label="Всего" value={String(stats.words_total)} />
          <StatCard label="Средний WPM" value={String(Math.round(stats.avg_wpm))} />
          <StatCard label="Серия дней" value={`${stats.streak_days} 🔥`} />
        </div>
      )}
      <EngineTiles
        status={status}
        modelNames={modelNames}
        onOpenModels={() => setTab('models')}
      />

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

const STATE_COLORS: Record<string, string> = {
  ready: '#4ade80',
  recording: '#e84142',
  processing: '#f0a500',
  loading: '#f0a500',
  error: '#e84142'
}

function EngineTiles({
  status,
  modelNames,
  onOpenModels
}: {
  status: EngineStatus | null
  modelNames: Record<string, string>
  onOpenModels: () => void
}): React.JSX.Element {
  const badgeColor = status ? (STATE_COLORS[status.state] ?? '#9b96b8') : '#9b96b8'
  const asrName = status?.asr_model ? (modelNames[status.asr_model] ?? status.asr_model) : '—'
  const fmtName = status?.fmt_model ? (modelNames[status.fmt_model] ?? status.fmt_model) : null

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
      <EngineTile
        icon="🎙"
        iconBg="#2a2354"
        badgeColor={badgeColor}
        label="Распознавание"
        title={status ? asrName : 'Подключение…'}
        subtitle={status ? (status.device === 'cuda' ? 'CUDA' : 'CPU') : ''}
        onClick={onOpenModels}
      />
      <EngineTile
        icon="✨"
        iconBg={fmtName ? '#2a2354' : '#241f3d'}
        badgeColor={fmtName ? badgeColor : undefined}
        label="Форматирование"
        title={fmtName ?? 'Правила'}
        subtitle={fmtName ? 'LLM включена' : 'LLM выключена — включить'}
        subtitleColor={fmtName ? undefined : '#f0a500'}
        onClick={onOpenModels}
      />
    </div>
  )
}

function EngineTile({
  icon,
  iconBg,
  badgeColor,
  label,
  title,
  subtitle,
  subtitleColor,
  onClick
}: {
  icon: string
  iconBg: string
  badgeColor?: string
  label: string
  title: string
  subtitle: string
  subtitleColor?: string
  onClick: () => void
}): React.JSX.Element {
  const [hover, setHover] = useState(false)
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        ...card,
        marginBottom: 0,
        padding: '14px 16px',
        display: 'flex',
        gap: 12,
        alignItems: 'center',
        cursor: 'pointer',
        borderColor: hover ? '#3a3654' : '#2a2740',
        transition: 'border-color 0.15s ease'
      }}
    >
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            background: iconBg,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 18
          }}
        >
          {icon}
        </div>
        {badgeColor && (
          <span
            style={{
              position: 'absolute',
              right: -2,
              bottom: -2,
              width: 11,
              height: 11,
              borderRadius: 6,
              background: badgeColor,
              border: '2px solid #14121f'
            }}
          />
        )}
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ color: '#9b96b8', fontSize: 11 }}>{label}</div>
        <div
          style={{
            fontSize: 14,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}
        >
          {title}
        </div>
        <div style={{ color: subtitleColor ?? '#9b96b8', fontSize: 11, marginTop: 2 }}>
          {subtitle}
        </div>
      </div>
      <span style={{ marginLeft: 'auto', color: '#9b96b8', fontSize: 14 }}>›</span>
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div style={{ ...card, flex: 1, marginBottom: 0, padding: '14px 16px' }}>
      <div style={{ color: '#9b96b8', fontSize: 12 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 600, marginTop: 4 }}>{value}</div>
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
