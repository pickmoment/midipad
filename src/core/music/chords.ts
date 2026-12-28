import { syllables, diatonic, mod12 } from './scales'
const intervals = new Map<string, number[]>([
  ['', [0, 4, 7]],
  ['maj', [0, 4, 7]],
  ['m', [0, 3, 7]],
  ['min', [0, 3, 7]],
  ['dim', [0, 3, 6]],
  ['aug', [0, 4, 8]],
  ['5', [0, 7]],
  ['6', [0, 4, 7, 9]],
  ['m6', [0, 3, 7, 9]],
  ['7', [0, 4, 7, 10]],
  ['maj7', [0, 4, 7, 11]],
  ['m7', [0, 3, 7, 10]],
  ['dim7', [0, 3, 6, 9]],
  ['m7b5', [0, 3, 6, 10]],
  ['9', [0, 4, 7, 10, 14]],
  ['maj9', [0, 4, 7, 11, 14]],
  ['m9', [0, 3, 7, 10, 14]],
  ['11', [0, 4, 7, 10, 14, 17]],
  ['maj11', [0, 4, 7, 11, 14, 17]],
  ['m11', [0, 3, 7, 10, 14, 17]],
  // In major and dominant 13ths, omit the 11th against the major third.
  ['13', [0, 4, 7, 10, 14, 21]],
  ['maj13', [0, 4, 7, 11, 14, 21]],
  ['m13', [0, 3, 7, 10, 14, 17, 21]],
  ['69', [0, 4, 7, 9, 14]],
  ['m69', [0, 3, 7, 9, 14]],
  ['7b5', [0, 4, 6, 10]],
  ['7#5', [0, 4, 8, 10]],
  ['7b9', [0, 4, 7, 10, 13]],
  ['7#9', [0, 4, 7, 10, 15]],
  ['7#11', [0, 4, 7, 10, 18]],
  ['maj7#11', [0, 4, 7, 11, 18]],
  ['7sus4', [0, 5, 7, 10]],
  ['9sus4', [0, 5, 7, 10, 14]],
  ['sus4', [0, 5, 7]],
  ['sus2', [0, 2, 7]],
  ['add9', [0, 4, 7, 14]],
  ['madd9', [0, 3, 7, 14]],
  ['add11', [0, 4, 7, 17]],
])

export const normalize = (text: string) => text.replaceAll('♯', '#').replaceAll('♭', 'b')
export function semitones(letter: string, accidental: string) {
  const index = syllables.includes(letter)
    ? syllables.indexOf(letter)
    : 'CDEFGAB'.indexOf(letter.toUpperCase())
  return diatonic[index] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0)
}
export function checked(n: number) {
  if (!Number.isInteger(n) || n < 0 || n > 127) throw Error('음높이는 C-1부터 G9까지 입력할 수 있어요.')
  return n
}

export function chordPitches(symbol: string, octave = 4, inversion = 0): number[] {
  const m = normalize(symbol.trim()).match(/^([A-Ga-g])([b#]?)([^/]*)(?:\/([A-Ga-g])([b#]?))?$/)
  const shape = m && intervals.get(m[3].replace(/^M(?=\d|$)/, 'maj').toLowerCase())
  if (!m || !shape) throw Error(`지원하지 않는 코드예요. “${symbol}”`)
  const root = (octave + 1) * 12 + semitones(m[1], m[2])
  const pitches = shape.map((n) => root + n)
  // Move one outer voice by an octave per inversion. Sort again for wide voicings.
  for (let i = 0; i < Math.min(128, Math.abs(Math.trunc(inversion))); i++) {
    if (inversion > 0) pitches[0] += 12
    else pitches[pitches.length - 1] -= 12
    pitches.sort((a, b) => a - b)
  }
  if (m[4]) {
    const bass = mod12(semitones(m[4], m[5]))
    const index = pitches.findIndex((n) => mod12(n) === bass)
    if (index > 0) pitches.splice(index, 1)
    if (index !== 0) pitches.unshift(pitches[0] - mod12(pitches[0] - bass))
  }
  return pitches.map(checked)
}
