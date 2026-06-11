import React, { useCallback, useEffect, useState } from 'react'

interface HistoryItem {
  id: number
  created_at: string
  formatted_text: string
  language: string
  duration_sec: number
  words: number
  wpm: number
  app_name: string | null
  guard_fallback: number
}

export function History(): React.JSX.Element {
  const [items, setItems] = useState<HistoryItem[]>([])
  const [query, setQuery] = useState('')

  const refresh = useCallback((q: string) => {
    void window.localflow.listHistory(q).then((r) => setItems(r as HistoryItem[]))
  }, [])

  useEffect(() => {
    refresh('')
    window.localflow.onDictationResult(() => refresh(query))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const t = setTimeout(() => refresh(query), 250)
    return () => clearTimeout(t)
  }, [query, refresh])

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input
          style={inputStyle}
          placeholder="Поиск по диктовкам…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          style={btn}
          onClick={() => {
            if (confirm('Удалить всю историю диктовок?')) {
              window.localflow.clearHistory()
              setTimeout(() => refresh(query), 200)
            }
          }}
        >
          Очистить всё
        </button>
      </div>
      {items.length === 0 && <span style={{ color: '#9b96b8' }}>Ничего не найдено</span>}
      {items.map((d) => (
        <div key={d.id} style={card}>
          <div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{d.formatted_text}</div>
          <div style={meta}>
            {new Date(d.created_at).toLocaleString()} · {d.language} ·{' '}
            {d.duration_sec?.toFixed(1)}с · {d.words} слов · {Math.round(d.wpm)} WPM
            {d.app_name ? ` · ${d.app_name}` : ''}
            {d.guard_fallback ? ' · ⚠ без LLM (guard)' : ''}
            <span style={{ float: 'right', display: 'flex', gap: 8 }}>
              <button
                style={btnSmall}
                onClick={() => navigator.clipboard.writeText(d.formatted_text)}
              >
                Копировать
              </button>
              <button
                style={btnSmall}
                onClick={() => {
                  window.localflow.deleteDictation(d.id)
                  setItems((prev) => prev.filter((x) => x.id !== d.id))
                }}
              >
                Удалить
              </button>
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  flex: 1,
  background: '#1c1930',
  border: '1px solid #2a2740',
  borderRadius: 8,
  padding: '10px 14px',
  color: '#eceaf5',
  fontSize: 14,
  outline: 'none'
}
const card: React.CSSProperties = {
  background: '#1c1930',
  border: '1px solid #2a2740',
  borderRadius: 12,
  padding: '14px 18px',
  marginBottom: 10
}
const meta: React.CSSProperties = {
  color: '#9b96b8',
  fontSize: 12,
  marginTop: 8,
  display: 'block',
  overflow: 'hidden'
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
const btnSmall: React.CSSProperties = { ...btn, padding: '3px 10px', fontSize: 12 }
