import type { MidiData } from 'midi-file'
import type { SectionArrangement } from './music/sectionArrangement'

/** Optional, non-overlapping song region. Both boundaries are absolute ticks, end exclusive. */
export interface Section {
  id: string
  name: string
  color: string
  start: number
  end: number
  arrangement?: SectionArrangement
  mix?: Record<string, { muted: boolean; volume: number }>
}

export interface Note {
  id: string
  pitch: number
  start: number
  duration: number
  velocity: number
  channel?: number
  releaseVelocity?: number
  sourceOrder?: [number, number]
  generated?: string
}
export interface Track {
  id: string
  name: string
  program: number
  channel: number
  color: string
  muted: boolean
  solo: boolean
  volume?: number
  notes: Note[]
  sourceIndex?: number
  generated?: { source: 'ai' | 'arranger'; part: string }
}
export interface Project {
  name: string
  ppq: number
  bpm: number
  numerator: number
  denominator: number
  /** Optional score metadata from multitrack text. */
  keyName?: string
  /** Explicit ending when the score contains trailing silent measures. */
  minBars?: number
  sections?: Section[]
  tracks: Track[]
  source?: MidiData
}
export const uid = () => crypto.randomUUID()
export const colors = ['#63e4bf', '#b29aff', '#74acff', '#ffab75', '#f28abd', '#ecd275']
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
export const barTicks = (p: Project) => (p.ppq * 4 * p.numerator) / p.denominator
export const pitchName = (n: number) =>
  ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][n % 12] + (Math.floor(n / 12) - 1)

export const MAX_NOTES = 200_000
export const DEFAULT_BPM = 120
