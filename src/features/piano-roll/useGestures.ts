import { useState, useEffect, useRef, useEffectEvent, type PointerEvent as PE } from 'react'
import { audio } from '@/core/audio/player'
import { clamp, uid, type Note } from '@/core/model'
import { copyNote } from '@/core/project'
import { snapPitch } from '@/core/music/scales'
import { type Point, type Props, ruler } from './types'
import type { Viewport } from './useViewport'
type Gesture = {
  mode: string
  point: Point
  pitch: number
  tick: number
  hit?: Note
  ids: Set<string>
  original: Note[]
  left: number
  top: number
  release?: () => void
}

export function useGestures(
  { t, sel, tool, snapping, step, scale, root, mode, select, commit, zoom, setZoom, seek }: Props,
  view: Viewport,
) {
  const {
    canvas,
    keys,
    bottom,
    px,
    height,
    vh,
    mid,
    left,
    row,
    toX,
    pitchAt,
    pianoPitchAt,
    at,
    setOffset,
    panX,
    panY,
  } = view
  const [draft, preview] = useState<Note[] | null>(null)
  const [box, setBox] = useState<[Point, Point] | null>(null)
  const [hover, setHover] = useState(-1)
  const gesture = useRef<Gesture | null>(null)
  const touches = useRef(new Map<number, Point>())
  const pinch = useRef({ distance: 0, zoom: 1, middle: { x: 0, y: 0 }, left: 0, mid: 0 })
  const notes = draft ?? t.notes
  const last = useRef({ duration: 0, velocity: 96 })
  const stepTick = snapping ? step : 1
  const snap = (n: number) => Math.max(0, Math.round(Math.round(n / stepTick) * stepTick))
  const key = (n: number) => (scale && t.channel !== 9 ? snapPitch(n, root, mode) : n)
  const locate = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  const hitAt = (x: number, y: number) =>
    notes.findLast(
      (n) =>
        n.pitch === pitchAt(y) && x >= toX(n.start) && x < toX(n.start) + Math.max(5, n.duration * px),
    )
  useEffect(
    () => () => {
      gesture.current?.release?.()
    },
    [],
  )
  const wheel = useEffectEvent((e: WheelEvent) => {
    const el = canvas.current!
    e.preventDefault()
    const { x, y } = el.getBoundingClientRect()
    const note = hitAt(e.clientX - x, e.clientY - y)
    if (e.altKey && note) {
      commit(
        t.notes.map((n) =>
          n === note ? { ...n, velocity: clamp(n.velocity - Math.sign(e.deltaY) * 4, 1, 127) } : n,
        ),
      )
      return
    }
    if (e.ctrlKey || e.metaKey) {
      const next = clamp(zoom * Math.exp(-e.deltaY * 0.004), Math.min(zoom, 0.35), 6)
      const dx = Math.max(0, e.clientX - x - keys) / px
      setZoom(next)
      setOffset(Math.max(0, left + dx * (1 - zoom / next)))
    } else {
      if (e.deltaX || e.shiftKey) panX(left + (e.deltaX || e.deltaY) / px)
      if (!e.shiftKey && e.deltaY) panY(mid - (e.deltaY / row) * 0.65)
    }
  })
  useEffect(() => {
    const el = canvas.current!
    const listener = (e: WheelEvent) => wheel(e)
    el.addEventListener('wheel', listener, { passive: false })
    return () => el.removeEventListener('wheel', listener)
  }, [canvas])
  function begin(e: PE<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    const point = locate(e),
      { x, y } = point,
      pitch = pitchAt(y),
      tick = snap(at(x))
    touches.current.set(e.pointerId, point)
    if (touches.current.size >= 2) {
      const [a, b] = touches.current.values()
      pinch.current = {
        distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        zoom,
        middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        left,
        mid,
      }
      cancel()
      return
    }
    const hit = hitAt(x, y)
    const g: Gesture = { point, pitch, tick, mode: '', ids: sel, original: t.notes, left, top: mid }
    gesture.current = g
    if (y < ruler) {
      if (x >= keys) {
        g.mode = 'seek'
        seek(tick)
      }
      return
    }
    if (y >= bottom) {
      if (x < keys || y < bottom + 30) return
      const near = notes
        .filter((n) => Math.abs(toX(n.start) + 3 - x) < 9)
        .sort((a, b) => Math.abs(toX(a.start) + 3 - x) - Math.abs(toX(b.start) + 3 - x))
      if (!near.length) return
      g.ids = sel.has(near[0].id)
        ? sel
        : new Set(near.filter((n) => n.start === near[0].start).map((n) => n.id))
      select(g.ids)
      g.mode = 'velocity'
      move(e)
      return
    }
    if (x < keys) {
      g.mode = 'piano'
      g.pitch = pianoPitchAt(x, y)
      g.release = audio.preview(t, g.pitch, 96, 10)
      setHover(g.pitch)
      return
    }
    if (tool === 'pan' || e.button === 1) {
      g.mode = 'pan'
      return
    }
    if (tool === 'erase' || e.button === 2) {
      g.mode = 'erase'
      move(e)
      return
    }
    if (hit && tool === 'split') {
      const cut = clamp(tick, hit.start, hit.start + hit.duration)
      if (cut > hit.start && cut < hit.start + hit.duration)
        commit(
          notes.flatMap((n) =>
            n === hit
              ? [
                  { ...n, duration: cut - n.start },
                  { ...copyNote(n), start: cut, duration: n.start + n.duration - cut },
                ]
              : n,
          ),
        )
      return
    }
    if (hit) {
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        const ids = new Set(sel)
        if (ids.has(hit.id)) ids.delete(hit.id)
        else ids.add(hit.id)
        select(ids)
        return
      }
      g.hit = hit
      g.ids = sel.has(hit.id) ? sel : new Set([hit.id])
      select(g.ids)
      const edge = Math.min(hit.duration * px * 0.25, e.pointerType === 'touch' ? 12 : 7)
      g.mode = e.altKey
        ? 'move'
        : x > toX(hit.start + hit.duration) - edge
          ? 'end'
          : x < toX(hit.start) + edge
            ? 'start'
            : 'move'
      if (e.altKey) {
        const copies = notes.filter((n) => g.ids.has(n.id)).map((n) => copyNote(n))
        g.original = [...notes, ...copies]
        g.ids = new Set(copies.map((n) => n.id))
        select(g.ids)
        preview(g.original)
      }
      last.current = { duration: hit.duration, velocity: hit.velocity }
      audio.preview(t, hit.pitch, hit.velocity)
      return
    }
    if (tool === 'select' || e.shiftKey || e.ctrlKey || tool === 'split') {
      g.mode = 'box'
      if (!e.shiftKey) {
        g.ids = new Set()
        select(g.ids)
      }
      return
    }
    const n: Note = {
      id: uid(),
      pitch: key(pitch),
      velocity: last.current.velocity,
      start: Math.max(0, Math.round(Math.floor(at(x) / stepTick) * stepTick)),
      duration: last.current.duration || Math.round(step),
      channel: t.channel,
    }
    g.mode = 'create'
    g.hit = n
    select(new Set([n.id]))
    preview([...notes, n])
    audio.preview(t, n.pitch, n.velocity)
  }
  function move(e: PE<HTMLCanvasElement>) {
    const point = locate(e),
      { x, y } = point
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, point)
    if (touches.current.size >= 2) {
      const [a, b] = touches.current.values(),
        s = pinch.current
      const next = clamp(
        (s.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / s.distance,
        Math.min(s.zoom, 0.35),
        6,
      )
      setZoom(next)
      panY(s.mid + ((a.y + b.y) / 2 - s.middle.y) / row)
      setOffset(
        Math.max(
          0,
          s.left + (((s.middle.x - keys) / s.zoom - ((a.x + b.x) / 2 - keys) / next) * zoom) / px,
        ),
      )
      return
    }
    const g = gesture.current
    if (!g) {
      const h = hitAt(x, y)
      e.currentTarget.style.cursor =
        y < ruler || x < keys
          ? 'pointer'
          : tool === 'pan'
            ? 'grab'
            : tool === 'erase'
              ? 'not-allowed'
              : tool === 'split'
                ? 'crosshair'
                : h
                  ? Math.min(x - toX(h.start), toX(h.start + h.duration) - x) <
                    Math.min(h.duration * px * 0.25, 7)
                    ? 'ew-resize'
                    : 'move'
                  : tool === 'draw'
                    ? 'crosshair'
                    : 'default'
      return
    }
    const pitch = g.mode === 'piano' ? pianoPitchAt(x, y) : pitchAt(y),
      tick = snap(at(x))
    if (g.mode === 'seek') seek(tick)
    else if (g.mode === 'pan') {
      panX(g.left - (x - g.point.x) / px)
      panY(g.top + (y - g.point.y) / row)
    } else if (g.mode === 'piano' && pitch !== g.pitch) {
      g.release?.()
      g.release = audio.preview(t, pitch, 96, 10)
      g.pitch = pitch
      setHover(pitch)
    } else if (g.mode === 'velocity') {
      const velocity = clamp(Math.round(((height - 6 - y) / (vh - 46)) * 127), 1, 127)
      last.current.velocity = velocity
      preview(g.original.map((n) => (g.ids.has(n.id) ? { ...n, velocity } : n)))
    } else if (g.mode === 'erase') {
      preview((prev) =>
        (prev ?? g.original).filter(
          (n) =>
            n.pitch !== pitch || x < toX(n.start) || x >= toX(n.start) + Math.max(5, n.duration * px),
        ),
      )
    } else if (g.mode === 'box') {
      setBox([g.point, point])
      const ids = new Set(g.ids)
      for (const n of notes)
        if (
          n.start + n.duration >= Math.min(g.tick, tick) &&
          n.start <= Math.max(g.tick, tick) &&
          n.pitch >= Math.min(g.pitch, pitch) &&
          n.pitch <= Math.max(g.pitch, pitch)
        )
          ids.add(n.id)
      select(ids)
    } else if (g.mode === 'create' && g.hit && Math.abs(x - g.point.x) > 4) {
      const start = Math.min(g.hit.start, tick)
      const duration = Math.max(1, Math.round(stepTick), Math.abs(tick - g.hit.start))
      last.current.duration = duration
      preview([...g.original, { ...g.hit, start, duration }])
    } else if (g.hit && ['move', 'start', 'end'].includes(g.mode)) {
      const delta = Math.round(Math.round((x - g.point.x) / px / stepTick) * stepTick)
      const shift = key(pitch) - key(g.pitch)
      if (g.mode === 'move' && hover !== pitch && pitch !== g.pitch)
        audio.preview(t, key(pitch), g.hit.velocity, 0.19)
      setHover(pitch)
      preview(
        g.original.map((n) => {
          if (!g.ids.has(n.id)) return n
          if (g.mode === 'move')
            return {
              ...n,
              start: Math.max(0, n.start + delta),
              pitch: shift ? key(clamp(n.pitch + shift, 0, 127)) : n.pitch,
            }
          const change = g.mode === 'start' ? clamp(delta, -n.start, n.duration - 1) : 0
          const duration = Math.max(1, n.duration + (g.mode === 'end' ? delta : -change))
          if (n === g.hit) last.current.duration = duration
          return { ...n, start: n.start + change, duration }
        }),
      )
    }
  }
  function cancel() {
    gesture.current?.release?.()
    gesture.current = null
    preview(null)
    setHover(-1)
    setBox(null)
  }
  function end(e: PE<HTMLCanvasElement>) {
    touches.current.delete(e.pointerId)
    if (
      gesture.current &&
      draft &&
      e.type !== 'pointercancel' &&
      (draft.length !== t.notes.length ||
        draft.some((n, i) => {
          const orig = t.notes[i]
          return (
            n.start !== orig.start ||
            n.pitch !== orig.pitch ||
            n.duration !== orig.duration ||
            n.velocity !== orig.velocity
          )
        }))
    )
      commit(draft)
    cancel()
  }
  return { begin, move, end, hitAt, locate, box, notes, hover }
}
