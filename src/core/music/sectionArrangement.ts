import type { Part } from './backing'
import { chordPitches } from './chords'
import type { Flavor, Mode } from './harmony'

export interface SectionArrangement {
  root: number
  mode: Mode
  symbols: string[]
  smooth: boolean
  flavor: Flavor
  parts: Part[]
  density: number
  swing: number
  variation: number
}

export function isSectionArrangement(value: unknown): value is SectionArrangement {
  if (!value || typeof value !== 'object') return false
  const a = value as SectionArrangement
  const integer = (n: number, max: number) => Number.isSafeInteger(n) && n >= 0 && n <= max
  if (
    !integer(a.root, 11) ||
    !['major', 'minor'].includes(a.mode) ||
    !['pop', 'ballad', 'jazz', 'lofi', 'bossa', 'house', 'citypop', 'cinematic'].includes(a.flavor) ||
    typeof a.smooth !== 'boolean' ||
    !integer(a.density, 100) ||
    !integer(a.swing, 100) ||
    !integer(a.variation, 1_000_000) ||
    !Array.isArray(a.parts) ||
    !a.parts.length ||
    a.parts.length > 5 ||
    new Set(a.parts).size !== a.parts.length ||
    !a.parts.every((part) => ['keys', 'bass', 'drums', 'strings', 'guitar'].includes(part)) ||
    !Array.isArray(a.symbols) ||
    !a.symbols.length ||
    a.symbols.length > 64
  )
    return false
  try {
    return a.symbols.every(
      (s) => typeof s === 'string' && s.length <= 16 && !/\s/.test(s) && chordPitches(s).length > 0,
    )
  } catch {
    return false
  }
}
