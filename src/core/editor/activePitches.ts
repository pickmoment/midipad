import type { Note } from '../model'

// Sweep note boundaries once. Reverse seeks and loop wraps use the same lookup.
// Count overlapping voices to keep a pitch lit until the last note releases.
export function indexPitches(notes: Note[]) {
  const events = notes
    .flatMap((n) => [
      { at: n.start, pitch: n.pitch, delta: 1 },
      { at: n.start + n.duration, pitch: n.pitch, delta: -1 },
    ])
    .sort((a, b) => a.at - b.at)
  let next = 0
  const counts = new Map<number, number>()
  let active = new Set<number>()
  return (tick: number) => {
    if (next > 0 && events[next - 1].at > tick) {
      next = 0
      counts.clear()
    }
    while (next < events.length && events[next].at <= tick) {
      const { pitch, delta } = events[next++]
      const count = (counts.get(pitch) ?? 0) + delta
      if (count) counts.set(pitch, count)
      else counts.delete(pitch)
    }
    if (active.size !== counts.size || [...active].some((pitch) => !counts.has(pitch)))
      active = new Set(counts.keys())
    return active
  }
}
