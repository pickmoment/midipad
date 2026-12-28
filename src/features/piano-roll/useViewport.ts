import { useState, useRef, useMemo, useLayoutEffect } from 'react'
import { clamp, barTicks, type Track } from '@/core/model'
import { endTick } from '@/core/project'
import { ruler, black, type Props } from './types'

function center(t: Track) {
  let count = 0,
    total = 0
  for (const n of t.notes)
    if (n.start < 15360) {
      total += n.pitch
      count++
    }
  return count ? Math.round(total / count) : t.channel === 9 ? 42 : 65
}
export function useViewport({ p, t, zoom, velocity, playing, offset, setOffset }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, resize] = useState([0, 0])
  const [width, height] = size
  const narrow = width < 670
  const keys = narrow ? 48 : 72
  const blackWidth = Math.round(keys * 0.62)
  const vh = velocity && height >= 160 ? clamp(Math.round(height * 0.19), 68, 142) : 0
  const bottom = height - vh
  const row = clamp(Math.floor((bottom - ruler) / 24), 14, 25)
  const grid = width - keys
  const px = (Math.max(178, grid / 4) / (p.ppq * 4)) * zoom
  const bar = barTicks(p)
  const duration = useMemo(() => endTick(p), [p])
  const [extent, extend] = useState(0)
  const length = Math.max(duration + bar * 4, bar * 16, playing ? extent : 0)

  const left = clamp(offset, 0, Math.max(0, length - grid / px))
  const [mid, setMid] = useState(() => center(t))
  const rows = (bottom - ruler) / row
  const top = clamp(Math.round(mid + rows / 2), Math.ceil(rows) - 1, 127)
  const toX = (tick: number) => keys + (tick - left) * px
  const toY = (pitch: number) => ruler + (top - pitch) * row
  const at = (x: number) => left + (x - keys) / px
  const pitchAt = (y: number) => clamp(top - Math.floor((y - ruler) / row), 0, 127)
  // The exposed white keys meet at the middle of each black key.
  const splitY = (pitch: number) => toY(pitch) + Math.floor(row / 2)
  const pianoPitchAt = (x: number, y: number) => {
    const pitch = pitchAt(y)
    if (t.channel === 9 || !black(pitch) || x < blackWidth) return pitch
    return y < splitY(pitch) ? pitch + 1 : pitch - 1
  }
  const panY = (m: number) => setMid(clamp(m, Math.floor(rows / 2), 127 - Math.round(rows / 2)))
  const panX = (n: number) => setOffset(clamp(n, 0, Math.max(0, length - grid / px)))
  useLayoutEffect(() => {
    const el = canvas.current!
    const obs = new ResizeObserver(([entry]) =>
      resize([Math.floor(entry.contentRect.width), Math.floor(entry.contentRect.height)]),
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  const follow = (cursor: number) => {
    if (!playing && cursor !== 0) return
    if (cursor + bar * 2 > length) extend(cursor + bar * 4)
    if (width > keys && (toX(cursor) > width - 3 || cursor < left)) setOffset(cursor)
  }
  return {
    canvas,
    width,
    height,
    keys,
    blackWidth,
    vh,
    bottom,
    row,
    grid,
    px,
    bar,
    length,
    left,
    mid,
    rows,
    top,
    toX,
    toY,
    at,
    pitchAt,
    splitY,
    pianoPitchAt,
    panY,
    panX,
    setOffset,
    follow,
  }
}
export type Viewport = ReturnType<typeof useViewport>
