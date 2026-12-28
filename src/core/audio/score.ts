import { tickToSeconds } from '../midi/tempo'
import type { Project, Track } from '../model'
// The player and the WAV renderer share the same score and synthesis code.
type Point = { tick: number; value: number }
export type Cue = {
  time: number
  duration: number
  program: number
  pitch: number
  velocity: number
  pan: number
  level?: number
  levels?: { time: number; value: number }[]
  bends?: { time: number; value: number }[]
}
export const DRUMS = -1
export const CLICK = -2

function indexAfter(points: Point[], tick: number) {
  let low = 0,
    high = points.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (points[mid].tick <= tick) low = mid + 1
    else high = mid
  }
  return low
}

function valueAt(points: Point[], tick: number, fallback: number) {
  return points[indexAfter(points, tick) - 1]?.value ?? fallback
}

function channelEvents(p: Project, track: Track) {
  const channels = Array.from({ length: 16 }, () => ({
    program: [] as Point[],
    bend: [] as Point[],
    pedal: [] as Point[],
    volume: [] as Point[],
    expression: [] as Point[],
    pan: [] as Point[],
  }))
  let tick = 0
  if (track.sourceIndex !== undefined) {
    for (const event of p.source?.tracks[track.sourceIndex] ?? []) {
      tick += event.deltaTime
      if (!('channel' in event)) continue
      const ch = channels[event.channel]
      if (event.type === 'programChange') {
        const first = event.channel === track.channel && !ch.program.length
        ch.program.push({ tick, value: first ? track.program : event.programNumber })
      } else if (event.type === 'pitchBend') {
        ch.bend.push({ tick, value: (event.value * 200) / 8192 })
      } else if (event.type === 'controller') {
        const pt = { tick, value: event.value }
        switch (event.controllerType) {
          case 7:
            ch.volume.push(pt)
            break
          case 10:
            ch.pan.push(pt)
            break
          case 11:
            ch.expression.push(pt)
            break
          case 64:
            if (event.value >= 64 !== (ch.pedal.at(-1)?.value ?? 0) >= 64) ch.pedal.push(pt)
            break
        }
      }
    }
  }
  return channels
}

export function makeScore(p: Project, start: number, end: number) {
  const cues: Cue[] = []
  const offset = tickToSeconds(p, start)
  const solo = p.tracks.some((t) => t.solo)
  for (const track of p.tracks) {
    if (track.muted || (solo && !track.solo) || track.volume === 0) continue
    const channels = channelEvents(p, track)
    const mix: Point[] = []
    for (const section of p.sections ?? []) {
      const setting = section.mix?.[track.id]
      if (!setting) continue
      mix.push({ tick: section.start, value: setting.muted ? 0 : setting.volume })
      mix.push({ tick: section.end, value: 1 })
    }
    for (const note of track.notes) {
      if (note.start >= end || note.velocity <= 0) continue
      const channel = note.channel ?? track.channel
      const ch = channels[channel]
      const drum = channel === 9
      let off = note.start + note.duration
      const nextPedal = indexAfter(ch.pedal, off)
      if (!drum && ch.pedal[nextPedal - 1]?.value >= 64) {
        off = ch.pedal[nextPedal]?.tick ?? (Number.isFinite(end) ? end : off + p.ppq * 4)
      }
      if (off <= start || (drum && note.start < start)) continue
      const on = Math.max(start, note.start)
      const at = tickToSeconds(p, on)
      const to = Math.min(end, off)
      const volume = (valueAt(ch.volume, on, 127) * valueAt(ch.expression, on, 127)) / 127 ** 2
      if (!volume) continue
      const baseLevel = volume * (track.volume ?? 1)
      const level = baseLevel * valueAt(mix, on, 1)
      const change = indexAfter(mix, on)
      if (!level && (drum || change >= mix.length || mix[change].tick >= to)) continue
      const cue: Cue = {
        time: at - offset,
        duration: tickToSeconds(p, to) - at,
        program: drum
          ? DRUMS
          : valueAt(ch.program, note.start, channel === track.channel ? track.program : 0),
        pitch: note.pitch,
        velocity: note.velocity,
        level,
        pan: (valueAt(ch.pan, on, 64) - 64) / 64,
      }
      // A held note should follow the mixer across boundaries without a new attack.
      if (!drum) {
        for (let i = change; i < mix.length && mix[i].tick < to; i++) {
          if (mix[i + 1]?.tick === mix[i].tick) continue
          cue.levels ??= []
          cue.levels.push({ time: tickToSeconds(p, mix[i].tick) - at, value: baseLevel * mix[i].value })
        }
      }
      if (!drum && ch.bend.length) {
        cue.bends = [{ time: 0, value: valueAt(ch.bend, on, 0) }]
        for (let i = indexAfter(ch.bend, on); i < ch.bend.length && ch.bend[i].tick < to; i++) {
          cue.bends.push({ time: tickToSeconds(p, ch.bend[i].tick) - at, value: ch.bend[i].value })
        }
      }
      cues.push(cue)
    }
  }
  return cues.sort((a, b) => a.time - b.time)
}
