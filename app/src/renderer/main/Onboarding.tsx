import React, { useEffect, useRef, useState } from 'react'
import type { ModelInfo } from './Models'

const RECOMMENDED_ASR_CUDA = 'qwen3-asr-1.7b'
const RECOMMENDED_ASR_CPU = 'whisper-large-v3-turbo'

export function Onboarding({
  hotkeyLabel,
  onDone
}: {
  hotkeyLabel: string
  onDone: () => void
}): React.JSX.Element {
  const [step, setStep] = useState(0)
  const [models, setModels] = useState<ModelInfo[]>([])
  const [device, setDevice] = useState<'cuda' | 'cpu'>('cpu')
  const [progress, setProgress] = useState<{ percent: number } | null>(null)
  const [practiceText, setPracticeText] = useState('')
  const [practiceDone, setPracticeDone] = useState(false)

  const recommendedId = device === 'cuda' ? RECOMMENDED_ASR_CUDA : RECOMMENDED_ASR_CPU
  const recommendedIdRef = useRef(recommendedId)
  recommendedIdRef.current = recommendedId

  useEffect(() => {
    window.localflow.onModelList((m) => setModels(m as ModelInfo[]))
    window.localflow.onEngineStatus((s) => setDevice((s as { device: 'cuda' | 'cpu' }).device))
    window.localflow.onDownloadProgress((raw) => {
      const p = raw as { model_id: string; percent: number }
      if (p.model_id === recommendedIdRef.current) setProgress({ percent: p.percent })
    })
    window.localflow.onDictationResult((r) => {
      setPracticeText((r as { formatted: string }).formatted)
      setPracticeDone(true)
    })
    void window.localflow.listModels().then((m) => setModels(m as ModelInfo[]))
    void window.localflow.requestEngineStatus()
  }, [])

  const recommended = models.find((m) => m.id === recommendedId)
  const asrReady = models.some((m) => m.category === 'asr' && m.state === 'active')

  const steps: React.JSX.Element[] = [
    <div key="welcome" style={{ textAlign: 'center' }}>
      <div style={{ fontSize: 48, marginBottom: 8 }}>🎙️</div>
      <h2 style={{ margin: '0 0 8px' }}>Добро пожаловать в LocalFlow</h2>
      <p style={muted}>
        Диктуй в любое приложение: зажми клавишу, говори — отформатированный текст появится у
        курсора. Всё работает локально, твой голос не покидает компьютер.
      </p>
      <button style={btnPrimary} onClick={() => setStep(1)}>
        Начать
      </button>
    </div>,

    <div key="model" style={{ textAlign: 'center' }}>
      <h2 style={{ margin: '0 0 8px' }}>Модель распознавания</h2>
      {asrReady ? (
        <>
          <p style={muted}>Модель загружена и готова к работе ✓</p>
          <button style={btnPrimary} onClick={() => setStep(2)}>
            Далее
          </button>
        </>
      ) : recommended && recommended.state === 'downloading' ? (
        <>
          <p style={muted}>Скачиваю {recommended.name}…</p>
          <div style={progressTrack}>
            <div style={{ ...progressFill, width: `${progress?.percent ?? 0}%` }} />
          </div>
          <p style={muted}>{(progress?.percent ?? 0).toFixed(0)}%</p>
        </>
      ) : (
        <>
          <p style={muted}>
            Для распознавания нужна модель (~
            {((recommended?.size_bytes ?? 1.7e9) / 1e9).toFixed(1)} ГБ, скачивается один раз).
            Рекомендуем {recommended?.name ?? 'модель'} —{' '}
            {device === 'cuda'
              ? 'лучшее качество русского с английскими терминами, словарь работает прямо в распознавании.'
              : 'хорошо понимает русский с английскими терминами.'}
          </p>
          <button
            style={btnPrimary}
            onClick={() => window.localflow.downloadModel(recommendedId)}
          >
            Скачать модель
          </button>
        </>
      )}
    </div>,

    <div key="practice" style={{ textAlign: 'center' }}>
      <h2 style={{ margin: '0 0 8px' }}>Попробуй!</h2>
      <p style={muted}>
        Кликни в поле ниже, зажми <kbd style={kbd}>{hotkeyLabel}</kbd>, скажи что-нибудь и
        отпусти.
      </p>
      <textarea
        style={textarea}
        placeholder="Сюда вставится твоя диктовка…"
        value={practiceText}
        onChange={(e) => setPracticeText(e.target.value)}
      />
      {practiceDone && <p style={{ color: '#86e3a1' }}>Получилось! 🎉</p>}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
        <button style={practiceDone ? btnPrimary : btn} onClick={onDone}>
          {practiceDone ? 'Готово' : 'Пропустить'}
        </button>
      </div>
    </div>
  ]

  return (
    <div style={wrap}>
      <div style={cardStyle}>{steps[step]}</div>
      <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginTop: 16 }}>
        {steps.map((_, i) => (
          <div key={i} style={{ ...dot, opacity: i === step ? 1 : 0.3 }} />
        ))}
      </div>
    </div>
  )
}

const wrap: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  minHeight: '70vh'
}
const cardStyle: React.CSSProperties = {
  background: '#1c1930',
  border: '1px solid #2a2740',
  borderRadius: 16,
  padding: '40px 48px',
  maxWidth: 520,
  margin: '0 auto'
}
const muted: React.CSSProperties = { color: '#9b96b8', fontSize: 14, lineHeight: 1.5 }
const btn: React.CSSProperties = {
  background: '#2a2740',
  color: '#eceaf5',
  border: 'none',
  borderRadius: 8,
  padding: '10px 24px',
  fontSize: 14,
  cursor: 'pointer'
}
const btnPrimary: React.CSSProperties = { ...btn, background: '#7c5cff' }
const kbd: React.CSSProperties = {
  background: '#2a2740',
  borderRadius: 4,
  padding: '2px 8px',
  fontSize: 13
}
const textarea: React.CSSProperties = {
  width: '100%',
  minHeight: 90,
  background: '#14121f',
  border: '1px solid #2a2740',
  borderRadius: 8,
  color: '#eceaf5',
  padding: 12,
  fontSize: 14,
  margin: '8px 0 12px',
  resize: 'none',
  boxSizing: 'border-box'
}
const dot: React.CSSProperties = {
  width: 8,
  height: 8,
  borderRadius: 4,
  background: '#7c5cff'
}
const progressTrack: React.CSSProperties = {
  height: 6,
  background: '#2a2740',
  borderRadius: 3,
  overflow: 'hidden',
  margin: '12px 0 4px'
}
const progressFill: React.CSSProperties = {
  height: '100%',
  background: '#7c5cff',
  transition: 'width 0.4s ease'
}
