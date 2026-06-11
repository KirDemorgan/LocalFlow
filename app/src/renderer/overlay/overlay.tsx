import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'

type OverlayState = 'hidden' | 'recording' | 'processing' | 'error'

const BAR_COUNT = 32

let soundsEnabled = true

function playTone(freq: number, durationMs: number, volume = 0.06): void {
  if (!soundsEnabled) return
  const ctx = new AudioContext()
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = freq
  osc.type = 'sine'
  gain.gain.setValueAtTime(volume, ctx.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000)
  osc.connect(gain).connect(ctx.destination)
  osc.start()
  osc.stop(ctx.currentTime + durationMs / 1000)
  osc.onended = () => void ctx.close()
}

function Waveform({ levelRef }: { levelRef: React.MutableRefObject<number> }): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const barsRef = useRef<number[]>(new Array(BAR_COUNT).fill(0.05))

  useEffect(() => {
    let raf = 0
    const draw = (): void => {
      const canvas = canvasRef.current
      if (canvas) {
        const ctx = canvas.getContext('2d')!
        const bars = barsRef.current
        bars.shift()
        bars.push(Math.min(1, levelRef.current * 8 + 0.05))
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        const barWidth = canvas.width / BAR_COUNT
        for (let i = 0; i < BAR_COUNT; i++) {
          const h = Math.max(3, bars[i] * canvas.height * 0.9)
          ctx.fillStyle = 'rgba(255,255,255,0.92)'
          const x = i * barWidth + barWidth * 0.25
          const y = (canvas.height - h) / 2
          ctx.beginPath()
          ctx.roundRect(x, y, barWidth * 0.5, h, 2)
          ctx.fill()
        }
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [levelRef])

  return <canvas ref={canvasRef} width={200} height={36} />
}

function App(): React.JSX.Element {
  const [state, setState] = useState<OverlayState>('hidden')
  const [errorMessage, setErrorMessage] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const levelRef = useRef(0)

  useEffect(() => {
    window.localflow.onOverlayState((next, message) => {
      const prev = stateRef.current
      const nextState = next as OverlayState
      stateRef.current = nextState
      setState(nextState)
      setErrorMessage(message ?? '')
      if (nextState === 'recording') {
        playTone(880, 90)
        startTimeRef.current = Date.now()
      } else if (nextState === 'processing' && prev === 'recording') {
        playTone(660, 90)
      } else if (nextState === 'hidden' && prev === 'recording') {
        playTone(440, 120)
      }
    })
    window.localflow.onAudioLevel((rms) => {
      levelRef.current = rms
    })
    window.localflow.onAppConfig((c) => {
      soundsEnabled = (c as { soundsEnabled: boolean }).soundsEnabled
    })
  }, [])

  const stateRef = useRef<OverlayState>('hidden')
  const startTimeRef = useRef(0)

  useEffect(() => {
    if (state !== 'recording') return
    const t = setInterval(() => setElapsed((Date.now() - startTimeRef.current) / 1000), 250)
    return () => clearInterval(t)
  }, [state])

  if (state === 'hidden') return <></>

  return (
    <div style={styles.wrap}>
      <div style={{ ...styles.pill, ...(state === 'error' ? styles.pillError : {}) }}>
        {state === 'recording' && (
          <>
            <div style={styles.recDot} />
            <Waveform levelRef={levelRef} />
            <span style={styles.timer}>
              {Math.floor(elapsed / 60)}:{String(Math.floor(elapsed % 60)).padStart(2, '0')}
            </span>
          </>
        )}
        {state === 'processing' && (
          <>
            <div style={styles.spinner} />
            <span style={styles.label}>Форматирую…</span>
          </>
        )}
        {state === 'error' && <span style={styles.label}>⚠ {errorMessage}</span>}
      </div>
      <style>{`
        @keyframes lf-spin { to { transform: rotate(360deg); } }
        @keyframes lf-pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.4; } }
      `}</style>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  wrap: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-end',
    height: '80px'
  },
  pill: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '10px 20px',
    borderRadius: 28,
    background: 'rgba(28, 25, 45, 0.92)',
    boxShadow: '0 4px 24px rgba(0,0,0,0.35)',
    minHeight: 36,
    fontFamily: 'system-ui, sans-serif'
  },
  pillError: { background: 'rgba(120, 35, 35, 0.94)' },
  recDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    background: '#e84142',
    animation: 'lf-pulse 1.2s ease-in-out infinite'
  },
  timer: { color: 'rgba(255,255,255,0.7)', fontSize: 13, fontVariantNumeric: 'tabular-nums' },
  label: { color: 'rgba(255,255,255,0.9)', fontSize: 14 },
  spinner: {
    width: 16,
    height: 16,
    border: '2px solid rgba(255,255,255,0.25)',
    borderTopColor: '#fff',
    borderRadius: '50%',
    animation: 'lf-spin 0.8s linear infinite'
  }
}

createRoot(document.getElementById('root')!).render(<App />)
