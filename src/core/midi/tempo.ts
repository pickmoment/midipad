import type { MidiData } from 'midi-file'
import type { Project } from '../model'
import { bpmOf } from './shared'
interface Segment {
  tick: number
  seconds: number
  secondsPerTick: number
}

// Source data is immutable across edits. Avoid rebuilding the entire tempo
// map for every scheduled note or every animation frame.
const maps = new WeakMap<MidiData, { bpm: number; ppq: number; segments: Segment[] }>()

function tempoMap(p: Project) {
  const { source, bpm, ppq } = p
  const cached = source && maps.get(source)
  if (cached?.bpm === bpm && cached.ppq === ppq) return cached.segments
  const changes: { tick: number; micros: number }[] = []
  let initial = 60_000_000 / bpm
  for (const track of source?.tracks ?? []) {
    let tick = 0
    for (const e of track) {
      tick += e.deltaTime
      if (e.type !== 'setTempo') continue
      if (tick) changes.push({ tick, micros: e.microsecondsPerBeat })
      else if (bpmOf(e.microsecondsPerBeat) === bpm) initial = e.microsecondsPerBeat
    }
  }
  const divisor = 1_000_000 * ppq
  const segments: Segment[] = [{ tick: 0, seconds: 0, secondsPerTick: initial / divisor }]
  for (const { tick, micros } of changes.sort((a, b) => a.tick - b.tick)) {
    const prev = segments[segments.length - 1]
    const seconds = prev.seconds + (tick - prev.tick) * prev.secondsPerTick
    segments.push({ tick, seconds, secondsPerTick: micros / divisor })
  }
  if (source) maps.set(source, { bpm, ppq, segments })
  return segments
}

function segmentAt(p: Project, key: 'tick' | 'seconds', value: number) {
  const segments = tempoMap(p)
  let lo = 0,
    hi = segments.length
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1
    if (segments[mid][key] <= value) lo = mid
    else hi = mid
  }
  return segments[lo]
}

export function tickToSeconds(p: Project, tick: number) {
  if (!p.source) return (tick * 60) / (p.ppq * p.bpm)
  const s = segmentAt(p, 'tick', tick)
  return s.seconds + (tick - s.tick) * s.secondsPerTick
}

export function secondsToTick(p: Project, seconds: number) {
  if (!p.source) return (seconds * p.ppq * p.bpm) / 60
  const s = segmentAt(p, 'seconds', seconds)
  return s.tick + (seconds - s.seconds) / s.secondsPerTick
}
