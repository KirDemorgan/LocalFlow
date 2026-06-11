import React, { useEffect, useState } from 'react'

interface Term {
  term: string
  usage_count: number
  created_at: string
}

export function Dictionary(): React.JSX.Element {
  const [terms, setTerms] = useState<Term[]>([])
  const [input, setInput] = useState('')

  useEffect(() => {
    window.localflow.onDictionaryList((t) => setTerms(t as Term[]))
    void window.localflow.listDictionary().then((t) => setTerms(t as Term[]))
  }, [])

  const add = (): void => {
    const term = input.trim()
    if (!term) return
    window.localflow.addTerm(term)
    setInput('')
  }

  return (
    <div>
      <p style={{ color: '#9b96b8', fontSize: 13, marginTop: 0 }}>
        Термины, которые должны писаться ровно так: названия библиотек, команды, имена.
        Они подсказываются распознаванию, передаются форматтеру и принудительно
        исправляются в готовом тексте («докер композ» → «docker compose»).
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input
          style={inputStyle}
          placeholder="например, docker compose"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button style={{ ...btn, ...btnPrimary }} onClick={add}>
          Добавить
        </button>
      </div>
      {terms.length === 0 && <span style={{ color: '#9b96b8' }}>Словарь пуст</span>}
      {terms.map((t) => (
        <div key={t.term} style={row}>
          <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: 14 }}>{t.term}</span>
          <span style={{ color: '#9b96b8', fontSize: 12, marginLeft: 'auto', marginRight: 12 }}>
            {t.usage_count > 0 ? `подсказан ${t.usage_count}×` : ''}
          </span>
          <button style={btnSmall} onClick={() => window.localflow.removeTerm(t.term)}>
            ✕
          </button>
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
const btn: React.CSSProperties = {
  background: '#2a2740',
  color: '#eceaf5',
  border: 'none',
  borderRadius: 8,
  padding: '8px 14px',
  fontSize: 13,
  cursor: 'pointer'
}
const btnPrimary: React.CSSProperties = { ...btn, background: '#7c5cff' }
const btnSmall: React.CSSProperties = { ...btn, padding: '4px 10px', fontSize: 12 }
const row: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  background: '#1c1930',
  border: '1px solid #2a2740',
  borderRadius: 10,
  padding: '10px 16px',
  marginBottom: 8
}
