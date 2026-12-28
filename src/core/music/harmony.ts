import { clamp, type Note } from '../model'
import { chordPitches, semitones } from './chords'
import { letters, mod12, scaleChords, scalePitches } from './scales'

export type Mode = 'major' | 'minor'
export type Flavor = 'pop' | 'ballad' | 'jazz' | 'lofi' | 'bossa' | 'house' | 'citypop' | 'cinematic'

// Four-bar phrases in C major / C minor, including borrowed chords and
// secondary dominants. Transpose the chord root and any slash bass together.
const phrases: Record<Flavor, Record<Mode, string[]>> = {
  pop: {
    major: ['C G Am F', 'Am7 Fadd9 C G', 'Fmaj7 G/B Em7 Am', 'Dm7 F G7 Cadd9'],
    minor: ['Cm Ab Eb Bb', 'Abmaj7 Bb Cm7 Eb', 'Cm Bb/D Ab G', 'Fm7 Ab Bb Cmadd9'],
  },
  ballad: {
    major: ['Cadd9 G/B Am7 C/G', 'Fmaj7 C/E Dm7 G7', 'Am7 Em7 Fadd9 Gsus4', 'Dm7 G7 Cadd9 C'],
    minor: ['Cmadd9 Bb Abmaj7 C7', 'Fm7 Cm/Eb Dm7b5 G7', 'Abmaj7 Bb Ebmaj7 G7', 'Fm7 G7 Cmadd9 Cm'],
  },
  jazz: {
    major: ['Dm9 G13 Cmaj9 A7b9', 'Em7 A7 Dm7 G7b9', 'Cmaj7 C7 Fmaj7 Fm6', 'Dm7 G9 Cmaj7 Cmaj9'],
    minor: ['Dm7b5 G7b9 Cm9 Cm6', 'Fm9 Bb13 Ebmaj7 Abmaj7', 'Cm7 F7 Dm7b5 G7#9', 'Fm7 G7b9 Cm6 C7b9'],
  },
  lofi: {
    major: ['Fmaj7 Em7 Dm9 Cmaj7', 'Dm9 G9sus4 Cmaj9 Am7', 'Cmaj7 Em7 Fmaj9 Fm6', 'Am9 Dm9 G9 Cmaj9'],
    minor: ['Cm9 Fm9 Bbadd9 Ebmaj7', 'Abmaj9 Gm7 Fm9 Gm7', 'Cm7 Fm11 Abmaj7 Bbadd9', 'Fm7 Gm7 Cm9 Cm7'],
  },
  bossa: {
    major: ['C69 A7b9 Dm9 G13', 'Em7 A9 Dm7 G7b9', 'Cmaj9 C7 Fmaj7 Fm6', 'Dm7 G9 C69 A7'],
    minor: ['Cm6 C7b9 Fm9 Bb13', 'Ebmaj7 Abmaj7 Dm7b5 G7b9', 'Cm69 Fm6 G7 Cm6', 'Fm9 Bb9 Ebmaj9 G7b9'],
  },
  house: {
    major: ['Am7 F C G', 'C Dm7 F Gsus4', 'Fadd9 Am7 G Dm7', 'Am7 G F G'],
    minor: ['Cm7 Bb Ab Bb', 'Cm9 Fm7 Abmaj7 Gm7', 'Ab Bb Cm7 Cm9', 'Fm7 Ab Cm Bb'],
  },
  citypop: {
    major: ['Fmaj7 G7/F Em7 Am9', 'Dm9 G13 Cmaj7 C7', 'Fmaj9 E7 Am7 D7', 'Dm7 G9sus4 Em7 A7b9'],
    minor: ['Abmaj7 Bb9 Gm7 Cm9', 'Fm9 Bb13 Ebmaj7 C7', 'Fm7 G7 Cm7 Eb7', 'Abmaj9 Bb/Ab Gm7 C7b9'],
  },
  cinematic: {
    major: ['Csus2 F/C Am7 Gsus4', 'Amadd9 Fmaj7 C/E G', 'Cadd9 Em Fsus2 Fm', 'Dm7 F Gsus4 Cadd9'],
    minor: ['Cmadd9 Abmaj7 Eb Bbsus4', 'Fm Ab Cm/G G', 'Cm Eb Abadd9 Fm7', 'Ab Bb Gsus4 Cmadd9'],
  },
}

// Dynamic programming lets an earlier choice anticipate the cost of the next
// change, both when harmonizing a melody and when picking keyboard inversions.
function bestPath<T>(
  rows: T[][],
  score: (option: T, bar: number) => number,
  transition: (from: T, to: T) => number,
) {
  let totals: number[] = []
  const parents: number[][] = []
  for (const [bar, options] of rows.entries()) {
    const previous: number[] = []
    totals = options.map((option) => {
      let best = bar ? -Infinity : 0
      let index = 0
      for (let i = 0; i < totals.length; i++) {
        const value = totals[i] + transition(rows[bar - 1][i], option)
        if (value > best) {
          best = value
          index = i
        }
      }
      previous.push(index)
      return best + score(option, bar)
    })
    parents.push(previous)
  }
  let index = totals.indexOf(Math.max(...totals))
  const result: T[] = []
  for (let bar = rows.length - 1; bar >= 0; bar--) {
    result.push(rows[bar][index])
    index = parents[bar][index]
  }
  return result.reverse()
}

function melodyWeights(notes: readonly Note[], start: number, ticks: number, bars: number) {
  const weights = Array.from({ length: bars }, () => Array<number>(12).fill(0))
  for (const note of notes) {
    const first = Math.max(0, Math.floor((note.start - start) / ticks))
    const end = note.start + note.duration
    for (let bar = first; bar < bars; bar++) {
      const downbeat = start + bar * ticks
      if (downbeat >= end) break
      const onset = Math.max(downbeat, note.start)
      const overlap = Math.min(end, downbeat + ticks) - onset
      const position = (onset - downbeat) / ticks
      const accent = position < 0.04 ? 1.7 : Math.abs(position - 0.5) < 0.04 ? 1.3 : 1
      weights[bar][mod12(note.pitch)] += overlap * accent * (0.5 + note.velocity / 127)
    }
  }
  return weights.map((row) => {
    const total = row.reduce((sum, n) => sum + n, 0)
    return row.map((n) => n / Math.max(ticks / 4, total))
  })
}

export function suggestProgression(
  root: number,
  mode: Mode,
  flavor: Flavor,
  bars: number,
  variant: number,
  melody: readonly Note[] = [],
  start = 0,
  barTicks = 1920,
): string[] {
  const count = clamp(Math.trunc(bars) || 1, 1, 64)
  const scale = scalePitches(root, mode)
  const transpose = (_: string, letter: string, accidental: string) =>
    letters[mod12(root + semitones(letter, accidental))]
  const patterns = phrases[flavor][mode].map((phrase) =>
    phrase.replace(/([A-G])([b#]?)/g, transpose).split(' '),
  )
  const seed = Math.abs(Math.trunc(variant)) || 0
  const phraseAt = (bar: number) => patterns[(seed + Math.floor(bar / 4)) % patterns.length]
  const plan = Array.from({ length: count }, (_, bar) => phraseAt(bar)[bar % 4])
  if (!melody.length || !(barTicks > 0)) return plan

  const weights = melodyWeights(melody, start, barTicks, count)
  const vocabulary = new Set(patterns.flat())
  const palette = new Set([...vocabulary, ...scaleChords(root, mode)])
  // Sustained accidentals can imply a secondary dominant. Keep these
  // alternatives out of bars with only brief chromatic passing notes.
  const chromatic = weights.map((row) => row.some((w, pc) => w > 0.3 && !scale.includes(pc)))
  const dominants = chromatic.some(Boolean) ? scale.map((pc) => letters[pc] + '7') : []
  const candidates = [...new Set([...palette, ...dominants])].map((symbol) => {
    const tones = chordPitches(symbol).map(mod12)
    const quality = Array.from({ length: 12 }, (_, pc) => {
      if (tones.includes(pc)) return 1
      if (tones.some((n) => mod12(pc - n) === 1)) return -0.8
      return scale.includes(pc) ? 0 : -0.5
    })
    return { symbol, tones, quality }
  })
  const rows = weights.map((row, bar) => {
    if (!row.some(Boolean)) return candidates.filter((c) => c.symbol === plan[bar])
    return chromatic[bar] ? candidates : candidates.filter((c) => palette.has(c.symbol))
  })
  return bestPath(
    rows,
    (candidate, bar) => {
      const fit = weights[bar].reduce((sum, w, pc) => sum + w * candidate.quality[pc], 0)
      const melodyScore = fit * 6
      if (candidate.symbol === plan[bar]) return melodyScore + 2
      if (phraseAt(bar).includes(candidate.symbol)) return melodyScore + 0.9
      return melodyScore + (vocabulary.has(candidate.symbol) ? 0.25 : 0)
    },
    (a, b) => {
      if (a.symbol === b.symbol) return -0.9
      const shared = a.tones.filter((pc) => b.tones.includes(pc)).length
      const motion = mod12(b.tones[0] - a.tones[0])
      if (motion === 0) return -0.3
      return Math.min(shared, 2) * 0.12 + (motion === 5 ? 0.35 : [2, 7, 10].includes(motion) ? 0.2 : 0)
    },
  ).map((candidate) => candidate.symbol)
}

// Degrees are zero-based indices here, ordered by preferred resolution.
const resolutions: Record<Mode, number[][]> = {
  major: [
    [3, 4, 5],
    [4, 6, 3],
    [5, 3, 1],
    [4, 0, 1],
    [0, 5, 3],
    [1, 3, 4],
    [0, 2, 5],
  ],
  minor: [
    [5, 3, 6],
    [4, 3, 0],
    [6, 5, 3],
    [4, 6, 0],
    [0, 5, 3],
    [6, 3, 4],
    [2, 0, 5],
  ],
}

export function nextChords(symbols: string[], root: number, mode: Mode): string[] {
  const chords = scaleChords(root, mode)
  const scale = scalePitches(root, mode)
  const last = symbols.at(-1)?.split('/')[0]
  if (!last) return [chords[0], chords[5], chords[3]]
  const tones = chordPitches(last).map(mod12)
  const degree = scale.indexOf(tones[0])
  const choices = resolutions[mode][degree] ?? [0, 3, 4]
  const dominant = tones.includes(mod12(tones[0] + 4)) && tones.includes(mod12(tones[0] + 10))
  const target = scale.indexOf(mod12(tones[0] + 5))
  const order = dominant && target >= 0 ? [target, ...choices] : choices
  return [...new Set(order)]
    .slice(0, 3)
    .map((i) => (i === 4 && mode === 'minor' ? letters[scale[i]] + '7' : chords[i]))
}

function inversions(symbol: string) {
  const pitches = chordPitches(symbol, 3)
  const choices: number[][] = []
  for (const pitch of pitches) {
    if (symbol.includes('/') && pitch !== pitches[0]) continue
    for (let low = 47 + mod12(pitch - 47); low <= 65; low += 12) {
      const notes = pitches.map((p) => low + mod12(p - low)).sort((a, b) => a - b)
      choices.push(notes)
      // Give extended chords room above the bass without changing it.
      if (notes.length >= 4 && notes[1] + 12 <= 77) {
        choices.push([low, ...notes.slice(2), notes[1] + 12])
      }
    }
  }
  return choices
}

function movement(a: number[], b: number[]) {
  // Match equal-sized chords in order. For changes in voice count, charge
  // each added or departing voice the distance to its nearest neighbour.
  if (a.length === b.length) return a.reduce((sum, n, i) => sum + Math.abs(n - b[i]), 0)
  const distance = (x: number[], y: number[]) => {
    let total = 0
    let i = 0
    for (const n of x) {
      while (i + 1 < y.length && Math.abs(n - y[i + 1]) < Math.abs(n - y[i])) i++
      total += Math.abs(n - y[i])
    }
    return total
  }
  return (distance(a, b) + distance(b, a)) / 2
}

export function voiceProgression(symbols: string[], smooth: boolean): number[][] {
  if (!smooth) return symbols.map((symbol) => chordPitches(symbol, 3))
  return bestPath(
    symbols.map(inversions),
    (notes) => {
      const center = (notes[0] + notes.at(-1)!) / 2
      const tightBass = notes[1] - notes[0] < 3 && notes[0] < 59
      const crowded = notes.length >= 4 && notes.at(-1)! - notes[0] < 3 * (notes.length - 1)
      return -Math.abs(center - 60) * 0.3 - (tightBass ? 2 : 0) - (crowded ? 1.5 : 0)
    },
    (a, b) => -movement(a, b),
  )
}
