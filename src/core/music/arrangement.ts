import { barTicks, clamp, type Note, type Project, type Track } from '../model'
import { makeTrack } from '../project'
import { applySong } from '../ai/transfer'
import { makeBacking, type Part } from './backing'
import { voiceProgression, type Flavor } from './harmony'

export function melodySource(track: Track, selection: Set<string>, cursor: number, bar: number) {
  const notes = track.notes.filter((n) => (n.channel ?? track.channel) !== 9)
  const selected = notes.filter((n) => selection.has(n.id))
  const first = selected.length ? selected.reduce((min, n) => Math.min(min, n.start), Infinity) : cursor
  const last = selected.reduce((max, n) => Math.max(max, n.start + n.duration), 0)
  const selectedBar = Math.floor(first / bar)
  return {
    track: notes,
    selection: selected,
    none: [],
    cursorBar: Math.floor(cursor / bar),
    selectedBar,
    selectedBars: clamp(Math.ceil(last / bar) - selectedBar, 1, 64),
  }
}

interface Arrangement {
  symbols: string[]
  start: number
  smooth: boolean
  flavor: Flavor
  parts: Part[]
  density: number
  swing: number
  variation: number
}

export function arrangeProject(project: Project, options: Arrangement) {
  const { symbols, parts, smooth } = options
  if (!symbols.length) throw Error('코드를 입력하거나 코드 추천을 눌러 주세요.')
  if (symbols.length > 64) throw Error('한 번에 64마디까지 반주를 만들 수 있어요.')
  if (!parts.length) throw Error('반주 악기를 하나 이상 선택해 주세요.')
  const bar = barTicks(project)
  if (bar < 1) throw Error('한 마디가 1틱보다 짧아요. 박자를 확인해 주세요.')
  const voicings = voiceProgression(symbols, smooth)
  const backing = makeBacking({
    ...options,
    voicings,
    barTicks: bar,
    numerator: project.numerator,
    denominator: project.denominator,
  })
  const inputs = backing.map(({ part, program, name, notes }) => ({
    ...makeTrack([], part === 'drums' ? -1 : program, name),
    notes,
  }))
  // Notes already use absolute ticks. Reuse the MIDI channel allocator and file limits.
  const result = applySong(project, { ...project, tracks: inputs }, 'add', new Set(), 0)
  const tracks = result.project.tracks.slice(project.tracks.length)
  return { result, tracks, voicings, end: Math.round(options.start + bar * symbols.length) }
}

export function previewProject(
  project: Project,
  track: Track,
  notes: Note[],
  backing: Track[],
): Project {
  const melody = { ...track, notes, muted: false, solo: false, volume: track.volume || 1 }
  return { ...project, tracks: notes.length ? [melody, ...backing] : backing }
}
