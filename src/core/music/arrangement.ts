import { barTicks, clamp, type Note, type Project, type Section, type Track } from '../model'
import { makeTrack } from '../project'
import { applySectionSong, applySong } from '../ai/transfer'
import { sectionBars } from '../sections'
import { makeBacking } from './backing'
import { isSectionArrangement, type SectionArrangement } from './sectionArrangement'
import { voiceProgression, type Mode } from './harmony'
export { isSectionArrangement, type SectionArrangement } from './sectionArrangement'

export function melodySource(
  track: Track,
  selection: Set<string>,
  cursor: number,
  bar: number,
  section?: Section,
) {
  const notes = track.notes.filter(
    (n) =>
      (n.channel ?? track.channel) !== 9 &&
      (!section || (n.start < section.end && n.start + n.duration > section.start)),
  )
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

type Arrangement = Omit<SectionArrangement, 'root' | 'mode'> & {
  start: number
  root?: number
  mode?: Mode
}

export function arrangeProject(project: Project, options: Arrangement, section?: Section) {
  const { symbols, parts, smooth } = options
  if (!symbols.length) throw Error('코드를 입력하거나 코드 추천을 눌러 주세요.')
  if (symbols.length > 64) throw Error('한 번에 64마디까지 반주를 만들 수 있어요.')
  if (!parts.length) throw Error('반주 악기를 하나 이상 선택해 주세요.')
  const bar = barTicks(project)
  if (bar < 1) throw Error('한 마디가 1틱보다 짧아요. 박자를 확인해 주세요.')
  if (section) {
    const bars = sectionBars(project, section)
    if (bars > 64) throw Error('구간을 64마디 이하로 나누고 반주를 만들어 주세요.')
    if (symbols.length !== bars)
      throw Error(`한 마디에 코드 하나씩 ${bars}개를 입력해 주세요. 현재 ${symbols.length}개예요.`)
  }
  const voicings = voiceProgression(symbols, smooth)
  const backing = makeBacking({
    ...options,
    start: section ? 0 : options.start,
    voicings,
    barTicks: bar,
    numerator: project.numerator,
    denominator: project.denominator,
  })
  const length = section ? section.end - section.start : Infinity
  const inputs = backing.map(({ part, program, name, notes }) => ({
    ...makeTrack([], part === 'drums' ? -1 : program, name),
    notes: section
      ? notes
          .filter((n) => n.start < length)
          .map((n) => ({ ...n, duration: Math.min(n.duration, length - n.start) }))
      : notes,
  }))
  if (section) {
    const { root = 0, mode = 'major', flavor, density, swing, variation } = options
    const arrangement = { root, mode, symbols, parts, smooth, flavor, density, swing, variation }
    if (!isSectionArrangement(arrangement)) throw Error('구간 반주 설정을 확인해 주세요.')
    const { result, tracks } = applySectionSong(
      project,
      section,
      { ...project, tracks: inputs },
      symbols.length,
      { source: 'arranger', parts },
    )
    result.project.sections = project.sections?.map((s) =>
      s.id === section.id ? { ...s, arrangement } : s,
    )
    return { result, tracks, voicings, end: section.end }
  }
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
  const includeMelody = notes.length && !backing.some((t) => t.id === track.id)
  return { ...project, tracks: includeMelody ? [melody, ...backing] : backing }
}
