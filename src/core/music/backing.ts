import type { Note } from '../model'
import { chordPitches } from './chords'
import type { Flavor } from './harmony'
import { makeNote } from './note'
import { mod12 } from './scales'

export type Part = 'keys' | 'bass' | 'drums' | 'strings' | 'guitar'

interface Options {
  flavor: Flavor
  symbols: string[]
  voicings: number[][]
  parts: Part[]
  start: number
  barTicks: number
  numerator: number
  denominator: number
  density: number
  swing: number
  variation: number
}

type Lane = Part | 'cymbals'

// Four cells per pulse. Lowercase ornaments are added as density rises.
// X sustained chord, C stab, L/M/H low/middle/high voice, U low voice up an octave.
// Bass uses R assigned bass, T third, F fifth, U octave, A approach to next bass.
const grooves: Record<Flavor, Record<Lane, string>> = {
  pop: {
    keys: 'X... ..c. X..c ..h.',
    bass: 'R... ..f. R.U. ..a.',
    drums: 'K... S..k K.K. S..s',
    cymbals: 'H.H. H.h. H.H. H.o.',
    guitar: 'X..c ..C. c.C. ..C.',
    strings: 'X... .... ..h. ..m.',
  },
  ballad: {
    keys: 'L.M. H.m. U.H. M.h.',
    bass: 'R... .... F... ..a.',
    drums: 'K... P... ..k. P...',
    cymbals: 'H.h. ..h. H.h. ..h.',
    guitar: 'L.h. M... H.m. ..h.',
    strings: 'L... ..m. X... ..h.',
  },
  jazz: {
    keys: '..C. ...c ..X. c...',
    bass: 'R... T.u. F... A...',
    drums: 'K.s. B... .s.. B.s.',
    cymbals: 'R... R.R. R... R.R.',
    guitar: 'C... C..c C... C..c',
    strings: 'H... ..h. M... ..l.',
  },
  lofi: {
    keys: 'X... ...c ..X. ...h',
    bass: 'R..u .... ..F. ...r',
    drums: 'K..k S..K ..K. S.k.',
    cymbals: 'H.h. H.hh H.h. H.Hh',
    guitar: '..H. ...m L... ..h.',
    strings: '..X. .... .... h...',
  },
  bossa: {
    keys: 'C... ..X. ..c. C...',
    bass: 'R..f ..F. R..u ..F.',
    drums: 'K..k P.K. K..k P.K.',
    cymbals: 'H.H. H.h. H.H. H.h.',
    guitar: 'X..C ..C. ..C. C..c',
    strings: 'M... ..h. .... H...',
  },
  house: {
    keys: '..C. ..C. .cC. ..Cc',
    bass: '..R. ..U. .fR. ..Ur',
    drums: 'K... K..k K... K..s',
    cymbals: 'h.O. A.O. h.O. A.O.',
    guitar: '..C. .c.. ..C. ...c',
    strings: 'X... ..x. X... ..x.',
  },
  citypop: {
    keys: 'X..C ..c. .X.. ..C.',
    bass: 'R..U ..F. .R.u ..T.',
    drums: 'K..K S.k. .K.K S.s.',
    cymbals: 'HhhH H.O. HhHh H.O.',
    guitar: '.c.C ..C. c..C .C.c',
    strings: '..X. ..m. .h.. C...',
  },
  cinematic: {
    keys: 'L... ..M. H... ..u.',
    bass: 'R... .... ..f. U...',
    drums: 'K... ..t. T... ..d.',
    cymbals: 'Y... .... ..r. ....',
    guitar: 'H... ..m. ..L. ..m.',
    strings: 'X..l M.H. X..m H.U.',
  },
}

const kit = {
  K: [36],
  P: [37],
  S: [38],
  A: [39],
  D: [41],
  H: [42],
  B: [44],
  T: [45],
  O: [46],
  Y: [49],
  R: [51],
}

function instruments(flavor: Flavor): Record<Part, [string, number]> {
  const electric = ['lofi', 'citypop', 'bossa', 'house'].includes(flavor)
  const upright = ['jazz', 'bossa', 'cinematic'].includes(flavor)
  return {
    keys: electric ? ['일렉트릭 피아노', 4] : ['피아노', 0],
    bass: ['베이스', upright ? 32 : flavor === 'house' ? 38 : 33],
    guitar: ['기타', ['ballad', 'bossa', 'cinematic'].includes(flavor) ? 24 : 27],
    strings: ['스트링', 48],
    drums: ['드럼', 0],
  }
}

// Group eighth-note meters into dotted beats or pairs with a trailing three (e.g. 7/8).
function pulseLengths(numerator: number, denominator: number) {
  if (denominator < 8 || numerator < 4) return Array<number>(numerator).fill(1)
  if (numerator % 3 === 0) return Array<number>(numerator / 3).fill(3)
  const pulses = Array<number>(Math.floor(numerator / 2)).fill(2)
  pulses[pulses.length - 1] += numerator % 2
  return pulses
}

function rhythm(options: Options, lane: Lane, bar: number, pulses: number[]) {
  const { start, barTicks, numerator, flavor, variation, swing, density } = options
  const pattern = grooves[flavor][lane].split(' ')
  const hits: { tick: number; beat: number; code: string; accent: number }[] = []
  const unit = barTicks / numerator
  let offset = start + bar * barTicks
  const end = Math.round(offset + barTicks)
  pulses.forEach((length, i) => {
    const beat = unit * length
    const fill = i === pulses.length - 1 && bar % 4 === 3
    let cells = pattern[i % 4]
    if (fill && lane === 'drums') {
      const first = cells[0] === '.' ? 'S' : cells[0].toUpperCase()
      cells = first + (variation % 2 ? 'tDd' : 'sTD')
    }
    if (fill && lane === 'bass' && !cells.includes('A')) cells = cells.slice(0, 3) + 'a'
    if (length === 3 && lane === 'cymbals' && cells[3] === '.') cells = cells.slice(0, 3) + 'h'
    for (let j = 0; j < 4; j++) {
      const code = cells[j].toUpperCase()
      if (code === '.') continue
      const soft = cells[j] !== code
      // A repeatable threshold keeps existing ornaments in place when adding more.
      const threshold = (variation * 43 + bar * 29 + i * 37 + j * 61 + code.charCodeAt(0)) % 100
      if (soft && threshold >= density) continue
      // Swing stretches the first half of each beat up to 2:1. Dotted beats already divide in three.
      const fraction =
        length === 3 ? [0, 1 / 6, 1 / 3, 2 / 3][j] : j / 4 + (Math.min(j, 4 - j) * swing) / 1200
      const tick = Math.min(end - 1, Math.round(offset + fraction * beat))
      if (hits.at(-1)?.tick === tick) continue
      const accent = (soft ? -16 : j === 0 ? 6 : 0) + (threshold % 9) - 4
      hits.push({ tick, beat, code, accent })
    }
    offset += beat
  })
  return hits
}

const bassPitch = (pitch: number) => 31 + mod12(pitch - 31)

function barPitches(part: Part, { symbols, voicings }: Options, bar: number): Record<string, number[]> {
  if (part === 'drums') return kit
  if (part === 'bass') {
    const chord = chordPitches(symbols[bar].split('/')[0])
    const root = bassPitch(chordPitches(symbols[bar])[0])
    const target = bassPitch(chordPitches(symbols[(bar + 1) % symbols.length])[0])
    return {
      R: [root],
      T: [bassPitch(chord[1])],
      F: [bassPitch(chord[2] ?? chord[1])],
      U: [root + 12],
      A: [target + (target > root ? -1 : 1)],
    }
  }
  let voices = voicings[bar]
  if (part === 'strings') voices = voices.slice(-3).map((p) => p + 12)
  if (part === 'guitar') voices = voices.slice(-4).filter((p) => p >= 40)
  return {
    X: voices,
    C: voices,
    L: [voices[0]],
    M: [voices[Math.floor(voices.length / 2)]],
    H: [voices[voices.length - 1]],
    U: [voices[0] + 12],
  }
}

const levels: Record<Lane, number> = {
  keys: 75,
  guitar: 64,
  strings: 54,
  bass: 88,
  drums: 95,
  cymbals: 65,
}

export function makeBacking(options: Options) {
  const { flavor, parts, symbols, start, barTicks, variation } = options
  const programs = instruments(flavor)
  const pulses = pulseLengths(options.numerator, options.denominator)
  return parts.map((part) => {
    const [name, program] = programs[part]
    const notes: Note[] = []
    const lanes: Lane[] = part === 'drums' ? ['drums', 'cymbals'] : [part]
    for (let bar = 0; bar < symbols.length; bar++) {
      const end = Math.round(start + (bar + 1) * barTicks)
      const pitches = barPitches(part, options, bar)
      for (const lane of lanes) {
        const hits = rhythm(options, lane, bar, pulses)
        hits.forEach(({ tick, beat, code, accent }, i) => {
          const next = hits[i + 1]?.tick ?? end
          const upstroke = part === 'guitar' && (variation + i + bar) % 2
          const voices = upstroke ? [...pitches[code]].reverse() : pitches[code]
          const gate = part === 'drums' ? 0.2 : code === 'C' ? 0.32 : flavor === 'house' ? 0.6 : Infinity
          const sustain = part === 'strings' ? 1 : part === 'bass' ? 0.87 : 0.94
          const duration = Math.max(1, Math.round(Math.min(gate * beat, (next - tick) * sustain)))
          voices.forEach((p, voice) => {
            const delay = part === 'guitar' ? Math.min(duration - 1, Math.round((voice * beat) / 40)) : 0
            notes.push(makeNote(p, tick + delay, duration - delay, levels[lane] + accent - voice * 2))
          })
        })
      }
    }
    notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch)
    return { part, name, program, notes }
  })
}
