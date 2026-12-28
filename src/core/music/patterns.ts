import { uid, type Note } from '../model'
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
