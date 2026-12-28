import { clamp } from '../model'
type Mode = 'major' | 'minor'
export const letters = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const syllables = ['도', '레', '미', '파', '솔', '라', '시']
export const diatonic = [0, 2, 4, 5, 7, 9, 11]
export const mod12 = (n: number) => ((n % 12) + 12) % 12

export function scalePitches(root: number, mode: Mode) {
  return (mode === 'major' ? diatonic : [0, 2, 3, 5, 7, 8, 10]).map((n) => mod12(n + root))
}

export function scaleChords(root: number, mode: Mode) {
  const suffixes =
    mode === 'major' ? ['', 'm', 'm', '', '', 'm', 'dim'] : ['m', 'dim', '', 'm', 'm', '', '']
  return scalePitches(root, mode).map((pc, i) => letters[pc] + suffixes[i])
}

export function snapPitch(pitch: number, root: number, mode: Mode) {
  const n = clamp(Math.round(pitch), 0, 127)
  if (scalePitches(root, mode).includes(n % 12)) return n
  return n === 127 ? n - 1 : n + 1
}
