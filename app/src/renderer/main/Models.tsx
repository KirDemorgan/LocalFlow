import React, { useEffect, useState } from 'react'

export interface ModelInfo {
  id: string
  name: string
  category: 'asr' | 'formatter'
  description: string
  languages: string
  size_bytes: number
  state: 'not_downloaded' | 'downloading' | 'downloaded' | 'active'
}

interface DownloadProgress {
  model_id: string
  percent: number
  bytes_done: number
  bytes_total: number
}

const STATE_LABEL: Record<ModelInfo['state'], string> = {
  not_downloaded: 'не скачана',
  downloading: 'скачивается…',
  downloaded: 'скачана',
  active: 'активна'
}

function formatGb(bytes: number): string {
  return `${(bytes / 1e9).toFixed(1)} ГБ`
}

export function Models(): React.JSX.Element {
  const [models, setModels] = useState<ModelInfo[]>([])
  const [progress, setProgress] = useState<Record<string, DownloadProgress>>({})
  const [activating, setActivating] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    window.localflow.onModelList((m) => {
      setModels(m as ModelInfo[])
      setActivating(null)
    })
    window.localflow.onDownloadProgress((raw) => {
      const p = raw as DownloadProgress
      setProgress((prev) => ({ ...prev, [p.model_id]: p }))
    })
    window.localflow.onModelError((raw) => {
      const e = raw as { model_id: string; message: string }
      setError(`${e.model_id}: ${e.message}`)
      setActivating(null)
    })
    void window.localflow.listModels().then((m) => setModels(m as ModelInfo[]))
  }, [])

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <button style={btn} onClick={() => window.localflow.openModelsFolder()}>
          📂 Открыть папку моделей
        </button>
      </div>
      {error && (
        <div style={errorBox} onClick={() => setError(null)}>
          ⚠ {error} <span style={{ opacity: 0.6 }}>(клик — скрыть)</span>
        </div>
      )}
      {models.length === 0 && <span style={{ color: '#9b96b8' }}>Загружаю список…</span>}
      {(['asr', 'formatter'] as const).map((cat) =>
        models.some((m) => m.category === cat) ? (
          <div key={cat}>
            <h3 style={sectionTitle}>
              {cat === 'asr' ? 'Распознавание речи' : 'Форматирование текста'}
            </h3>
            {models.filter((m) => m.category === cat).map(renderModel)}
          </div>
        ) : null
      )}
      <p style={{ color: '#9b96b8', fontSize: 12 }}>
        Qwen3-ASR (лучшее распознавание русско-английской смеси) и GigaAM-v3 (лучший чисто русский)
        появятся в каталоге следующими.
      </p>
    </div>
  )

  function renderModel(m: ModelInfo): React.JSX.Element {
        const p = progress[m.id]
        const isActivating = activating === m.id
        return (
          <div key={m.id} style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>
                  {m.name}{' '}
                  <span style={{ ...badge, ...(m.state === 'active' ? badgeActive : {}) }}>
                    {isActivating ? 'загружается…' : STATE_LABEL[m.state]}
                  </span>
                </div>
                <div style={{ color: '#9b96b8', fontSize: 13, marginTop: 4 }}>{m.description}</div>
                <div style={{ color: '#9b96b8', fontSize: 12, marginTop: 2 }}>
                  {m.languages} · {formatGb(m.size_bytes)}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                {m.state === 'not_downloaded' && (
                  <button style={btn} onClick={() => window.localflow.downloadModel(m.id)}>
                    Скачать
                  </button>
                )}
                {m.state === 'downloading' && (
                  <button style={btn} onClick={() => window.localflow.cancelDownload(m.id)}>
                    Отменить
                  </button>
                )}
                {m.state === 'downloaded' && (
                  <>
                    <button
                      style={{ ...btn, ...btnPrimary }}
                      disabled={isActivating}
                      onClick={() => {
                        setActivating(m.id)
                        window.localflow.activateModel(m.id)
                      }}
                    >
                      {m.category === 'formatter' ? 'Включить' : 'Активировать'}
                    </button>
                    <button style={btn} onClick={() => window.localflow.deleteModel(m.id)}>
                      Удалить
                    </button>
                  </>
                )}
                {m.state === 'active' && m.category === 'formatter' && (
                  <button style={btn} onClick={() => window.localflow.deactivateFormatter()}>
                    Отключить
                  </button>
                )}
              </div>
            </div>
            {m.state === 'downloading' && (
              <div style={{ marginTop: 12 }}>
                <div style={progressTrack}>
                  <div style={{ ...progressFill, width: `${p?.percent ?? 0}%` }} />
                </div>
                <div style={{ color: '#9b96b8', fontSize: 12, marginTop: 4 }}>
                  {p
                    ? `${formatGb(p.bytes_done)} из ${formatGb(p.bytes_total)} (${p.percent.toFixed(0)}%)`
                    : 'подготовка…'}
                </div>
              </div>
            )}
          </div>
        )
  }
}

const sectionTitle: React.CSSProperties = {
  fontSize: 13,
  color: '#c9c4e4',
  margin: '20px 0 10px'
}
const card: React.CSSProperties = {
  background: '#1c1930',
  border: '1px solid #2a2740',
  borderRadius: 12,
  padding: '16px 20px',
  marginBottom: 12
}
const badge: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 400,
  color: '#9b96b8',
  border: '1px solid #2a2740',
  borderRadius: 10,
  padding: '2px 8px',
  marginLeft: 8,
  verticalAlign: 'middle'
}
const badgeActive: React.CSSProperties = {
  color: '#86e3a1',
  borderColor: '#2f5c3c',
  background: '#1c2f23'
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
const btnPrimary: React.CSSProperties = { background: '#7c5cff' }
const progressTrack: React.CSSProperties = {
  height: 6,
  background: '#2a2740',
  borderRadius: 3,
  overflow: 'hidden'
}
const progressFill: React.CSSProperties = {
  height: '100%',
  background: '#7c5cff',
  transition: 'width 0.4s ease'
}
const errorBox: React.CSSProperties = {
  background: '#3a1f24',
  border: '1px solid #b3404a',
  borderRadius: 8,
  padding: '10px 14px',
  marginBottom: 12,
  fontSize: 13,
  cursor: 'pointer'
}
