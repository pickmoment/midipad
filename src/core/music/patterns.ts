import { MAX_NOTES, uid, type Note } from '../model'
import { makeNote } from './note'
// Each row is a 16-step bar. Lowercase hits are softer ghost notes.
const patterns = new Map<string, [number, string][]>([
  [
    'Pop',
    [
      [36, 'X.......X.X.....'],
      [38, '....X.......X...'],
      [42, 'X.x.X.x.X.x.X.x.'],
    ],
  ],
  [
    'House',
    [
      [36, 'X...X...X...X...'],
      [39, '....X.......X...'],
      [46, '..X...X...X...X.'],
    ],
  ],
  [
    'Hip Hop',
    [
      [36, 'X..x...X..X....x'],
      [38, '....X.......X...'],
      [42, 'X.x.X.xxX.x.X.xx'],
    ],
  ],
  [
    'Funk',
    [
      [36, 'X..X..X...X..X..'],
      [38, '....X..x.x..X.x.'],
      [42, 'XxxxXx.xXxxxXx..'],
      [46, '......X.......X.'],
    ],
  ],
])
export const drumPresets = [...patterns.keys()]

export function drumPattern(preset: string, ppq: number, start = 0, bar = ppq * 4): Note[] {
  const rows = patterns.get(preset)
  if (!rows) throw Error('드럼 패턴을 선택해 주세요.')
  const notes: Note[] = []
  for (let i = 0; i < 16; i++) {
    for (const [pitch, hits] of rows) {
      if (hits[i] === '.') continue
      notes.push(
        makeNote(
          pitch,
          Math.round(start + (i * bar) / 16),
          Math.max(1, Math.round(bar / 32)),
          hits[i] === 'X' ? 108 : 68,
        ),
      )
    }
  }
  return notes
}

// Repeat a one-bar pattern at its original position, retaining rests and
// trimming the final partial bar. An optional fill replaces the last four steps.
export function fillDrums(hits: Note[], start: number, end: number, bar: number, ending: boolean) {
  const count = Math.ceil((end - start) / bar)
  if (bar < 1 || count > 10000 || count * hits.length > MAX_NOTES)
    throw Error('드럼 패턴이 너무 깁니다. 구간을 줄여 주세요.')
  const notes: Note[] = []
  const fillStart = ending ? Math.max(start, end - bar / 4) : end
  for (let i = 0; i < count; i++) {
    for (const hit of hits) {
      const at = Math.round(hit.start + i * bar)
      if (at >= fillStart) continue
      notes.push({ ...hit, id: uid(), start: at, duration: Math.min(hit.duration, end - at) })
    }
  }
  if (ending) {
    for (const [j, pitch] of [38, 38, 47, 45].entries()) {
      const at = Math.round(fillStart + (j * (end - fillStart)) / 4)
      if (at >= end) continue
      notes.push({
        id: uid(),
        start: at,
        duration: Math.min(end - at, Math.max(1, Math.round(bar / 32))),
        pitch,
        velocity: 85 + j * 10,
      })
    }
  }
  return notes
}

export function arpeggiate(
  notes: Note[],
  step: number,
  direction: 'up' | 'down' | 'updown' = 'up',
): Note[] {
  if (!Number.isFinite(step) || step < 1) throw Error('아르페지오 간격을 확인해 주세요.')
  const sorted = [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch)
  const result: Note[] = []
  for (let i = 0; i < sorted.length;) {
    const start = sorted[i].start
    const group: Note[] = []
    let end = start
    while (i < sorted.length && sorted[i].start === start) {
      const n = sorted[i++]
      group.push(n)
      end = Math.max(end, start + n.duration)
    }
    if (sorted[i]) end = Math.min(end, sorted[i].start)
    if (direction === 'down') group.reverse()
    if (direction === 'updown') group.push(...group.slice(1, -1).reverse())
    for (let j = 0; Math.round(start + j * step) < end; j++) {
      if (result.length >= 100000) throw Error('선택 영역을 줄이거나 간격을 늘려 주세요.')
      const onset = Math.round(start + j * step)
      const duration = Math.min(end, Math.round(start + (j + 1) * step)) - onset
      result.push({ ...group[j % group.length], id: uid(), start: onset, duration })
    }
  }
  return result
}
