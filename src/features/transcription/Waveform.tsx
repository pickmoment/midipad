import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { sampleRate } from '@/core/transcription/types'
import { clamp } from '@/core/model'
import { recordingSeconds } from './input'
import styles from './Transcribe.module.css'

function time(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

export function RecordingTime() {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const timer = setInterval(() => setElapsed((Date.now() - start) / 1000), 250)
    return () => clearInterval(timer)
  }, [])
  return (
    <span className={styles.red}>
      녹음 중 {time(elapsed)} / {time(recordingSeconds)}
    </span>
  )
}

function timestamp(samples: number) {
  const tenths = Math.round((samples * 10) / sampleRate)
  return time(tenths / 10) + '.' + (tenths % 10)
}

function TimeField({
  label,
  value,
  change,
}: {
  label: string
  value: number
  change: (sample: number) => void
}) {
  const [draft, edit] = useState<string>()
  return (
    <label>
      {label}
      <input
        value={draft ?? timestamp(value)}
        inputMode="decimal"
        title="분:초 또는 초 단위 입력"
        onFocus={(e) => e.target.select()}
        onChange={(e) => edit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={() => {
          if (draft === undefined) return
          const match = /^(?:(\d+):)?(\d+(?:[.,]\d+)?)$/.exec(draft.trim())
          if (match) {
            const seconds = Number(match[2].replace(',', '.'))
            if (!match[1] || seconds < 60)
              change(Math.round((Number(match[1] ?? 0) * 60 + seconds) * sampleRate))
          }
          edit(undefined)
        }}
      />
    </label>
  )
}

export function Waveform({
  samples,
  name,
  start,
  end,
  disabled,
  selectRange,
}: {
  samples: Float32Array
  name: string
  start: number
  end: number
  disabled: boolean
  selectRange: (start: number, end: number) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<'start' | 'end'>('start')
  const length = samples.length
  const minimum = Math.min(length, Math.round(sampleRate * 0.1))
  const setStart = (value: number) => selectRange(clamp(value, 0, end - minimum), end)
  const setEnd = (value: number) => selectRange(start, clamp(value, start + minimum, length))
  function move(e: PointerEvent<HTMLDivElement>) {
    if (disabled || !e.isPrimary) return
    const el = e.currentTarget
    const bounds = el.getBoundingClientRect()
    const value = Math.round(((e.clientX - bounds.left) / bounds.width) * length)
    if (e.type === 'pointerdown') {
      if (e.button !== 0) return
      el.setPointerCapture(e.pointerId)
      drag.current = value < (start + end) / 2 ? 'start' : 'end'
    }
    if (!el.hasPointerCapture(e.pointerId)) return
    if (drag.current === 'start') setStart(value)
    else setEnd(value)
  }
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, 900, 96)
    const peaks = new Float32Array(150)
    for (let i = 0; i < samples.length; i++) {
      const bar = Math.floor((i * peaks.length) / samples.length)
      peaks[bar] = Math.max(peaks[bar], Math.abs(samples[i]))
    }
    const scale = 92 / Math.max(0.01, ...peaks)
    ctx.fillStyle = '#63e4bf'
    peaks.forEach((peak, i) => {
      const height = Math.max(3, peak * scale)
      ctx.fillRect(i * 6, (96 - height) / 2, 4, height)
    })
  }, [samples])
  return (
    <div className={styles.wave}>
      <div className={styles.info}>
        <b title={name}>{name}</b>
        <small>
          선택 {timestamp(end - start)} / 전체 {timestamp(length)}
        </small>
      </div>
      <div className={styles.timeline} aria-hidden="true" onPointerDown={move} onPointerMove={move}>
        <canvas ref={canvas} width={900} height={96} />
        <div
          className={styles.range}
          style={{ left: (100 * start) / length + '%', right: 100 * (1 - end / length) + '%' }}
        />
      </div>
      <fieldset className={styles.times} disabled={disabled} aria-label="변환 구간">
        <TimeField label="시작" value={start} change={setStart} />
        <TimeField label="끝" value={end} change={setEnd} />
        <button disabled={!start && end === length} onClick={() => selectRange(0, length)}>
          전체 선택
        </button>
      </fieldset>
    </div>
  )
}
