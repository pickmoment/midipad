import {
  barTicks,
  MAX_NOTES,
  pitchName,
  uid,
  type Note,
  type Project,
  type Section,
  type Track,
} from '../model'
import { endTick, instrument, makeTrack, titleFor } from '../project'
import { sectionBars } from '../sections'
import { songLimits } from './parse'
import { generatedSignature, occupiedSlots } from './generated'

function selectedParts(project: Project, selection?: Set<string>) {
  const parts: { track: Track; notes: Note[] }[] = []
  let origin = selection ? Infinity : 0
  let count = 0
  for (const track of project.tracks) {
    const notes = selection ? track.notes.filter((n) => selection.has(n.id)) : track.notes
    if (!notes.length) continue
    parts.push({ track, notes })
    count += notes.length
    if (selection) for (const note of notes) origin = Math.min(origin, note.start)
  }
  if (!count) throw Error(selection ? '먼저 음표를 선택해 주세요.' : '내보낼 음표가 없어요.')
  if (selection && count !== selection.size) throw Error('선택한 음표가 변경됐어요. 다시 선택해 주세요.')
  return { parts, origin, count }
}

function beats(ticks: number, ppq: number) {
  if (ticks % ppq === 0) return String(ticks / ppq)
  let a = ticks,
    b = ppq
  while (b) [a, b] = [b, a % b]
  return `${ticks / a}/${ppq / a}`
}

// Only emit lengths that land exactly on a tick. For phrases with overlapping
// onsets or irregular timing, use rational quarter-note beats for the whole part.
function quickText(notes: Note[], origin: number, ppq: number, bar: number, endTick: number) {
  if (notes.length > songLimits.phraseNotes || !Number.isInteger(bar)) return
  const lengths = [1, 2, 4, 8, 16, 32, 64, 128]
    .flatMap((d) => [
      { ticks: (6 * ppq) / d, text: d + '.' },
      { ticks: (4 * ppq) / d, text: String(d) },
    ])
    .filter((d) => Number.isInteger(d.ticks))
  const tokens: string[] = []
  let tick = 0
  function emit(token: string, ticks: number) {
    if (tick && tick % bar === 0) tokens.push('|')
    tokens.push(token)
    tick += ticks
  }
  function lengthFor(remaining: number) {
    const available = Math.min(remaining, bar - (tick % bar))
    return lengths.find((d) => d.ticks <= available)
  }
  function fill(end: number, symbol: 'R' | '-') {
    while (tick < end) {
      const d =
        lengthFor(end - tick) ??
        (symbol === 'R' && ppq % 64 === 0 && end - tick >= ppq / 64
          ? { ticks: ppq / 64, text: '256' }
          : undefined)
      if (!d || tokens.length >= songLimits.phraseNotes) return false
      emit(symbol + ':' + d.text, d.ticks)
    }
    return true
  }
  let i = 0
  while (i < notes.length) {
    const start = notes[i].start - origin
    if (tick > start || !fill(start, 'R')) return
    const from = i
    let longest = 0
    while (i < notes.length && notes[i].start === notes[from].start) {
      if (i > from && notes[i].pitch === notes[i - 1].pitch) return
      longest = Math.max(longest, notes[i++].duration)
    }
    const first = lengthFor(longest)
    if (!first) return
    const voices: string[] = []
    for (let j = from; j < i; j++) {
      const n = notes[j]
      const length = n.duration === longest ? first : lengths.find((d) => d.ticks === n.duration)
      // A tie continues every voice ending at the boundary.
      if (!length || (n.duration < longest && n.duration >= first.ticks)) return
      voices.push(`${pitchName(n.pitch)}:${length.text}@${n.velocity}`)
    }
    // Brackets distinguish G7 and C9 pitches from chord symbols.
    const grouped = voices.length > 1 || /[79]:/.test(voices[0])
    emit(grouped ? '[' + voices.join(' ') + ']' : voices[0], first.ticks)
    if (!fill(start + longest, '-') || tokens.length > songLimits.phraseNotes) return
  }
  if (!fill(endTick, 'R')) return
  return tokens.join(' ')
}

function tickLimit(p: Project) {
  return Math.min(0x0fffffff, Math.floor((500000 * p.ppq * 4) / p.denominator))
}

export function songText(project: Project, selection?: Set<string>, key = project.keyName): string {
  const { parts, origin, count } = selectedParts(project, selection)
  if (parts.length > songLimits.tracks || count > songLimits.notes)
    throw Error('한 번에 32개 트랙, 음표 50,000개까지 내보낼 수 있어요. 구간을 줄여 주세요.')
  const { ppq, bpm, numerator, denominator } = project
  const bar = barTicks(project)
  let last = 0
  for (const part of parts) {
    for (const n of part.notes) last = Math.max(last, n.start - origin + n.duration)
  }
  const measures = Math.max(selection ? 0 : (project.minBars ?? 0), Math.ceil(last / bar))
  if (measures > songLimits.bars || measures * bar > tickLimit(project))
    throw Error('내보낼 구간이 너무 길어요. 10,000마디 이내로 더 짧은 구간을 선택해 주세요.')
  const title =
    project.name
      .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
      .trim()
      .slice(0, 255) || 'Untitled'
  const lines = [`@title ${title}`, `@bpm ${bpm}`, `@time ${numerator}/${denominator}`]
  if (key?.trim()) {
    if (!/^[A-G][#b]? (Major|Minor)$/i.test(key.trim()))
      throw Error('조성을 C Major 또는 A Minor처럼 입력해 주세요.')
    lines.push('@key ' + key.trim())
  }
  for (const part of parts) {
    const notes = [...part.notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch)
    lines.push('', '@track ' + titleFor(instrument(part.track)))
    const quick = quickText(notes, origin, ppq, bar, measures * bar)
    if (quick) lines.push(quick)
    else
      for (const n of notes) {
        lines.push(
          `@note ${pitchName(n.pitch)} ${beats(n.start - origin, ppq)} ${beats(n.duration, ppq)} ${n.velocity}`,
        )
      }
  }
  const text = lines.join('\n')
  if (text.length > songLimits.chars) throw Error('텍스트가 너무 길어요. 더 짧은 구간을 선택해 주세요.')
  return text
}

function occupiedChannels(project: Project) {
  const used = new Set([9])
  for (const t of project.tracks) {
    used.add(t.channel)
    for (const n of t.notes) if (n.channel !== undefined) used.add(n.channel)
    if (t.sourceIndex !== undefined) {
      for (const e of project.source?.tracks[t.sourceIndex] ?? []) {
        if ('channel' in e && e.type !== 'channelPrefix') used.add(e.channel)
      }
    }
  }
  return used
}

function prepareSong(project: Project, song: Project, offset: number) {
  if (song.ppq !== project.ppq)
    throw Error('곡의 시간 해상도(PPQ)가 달라요. 현재 프로젝트에서 다시 읽어 주세요.')
  if (!song.tracks.length || song.tracks.some((t) => !t.notes.length))
    throw Error('모든 트랙에 음표가 있어야 해요.')
  if (!Number.isSafeInteger(offset) || offset < 0) throw Error('삽입 위치를 확인해 주세요.')

  const limit = tickLimit(project)
  const nextSelection = new Set<string>()
  function insert(track: Track, channel: number): Note[] {
    return track.notes.map(({ pitch, start, duration, velocity }) => {
      if (
        ![pitch, start, duration, velocity].every(Number.isSafeInteger) ||
        pitch < 0 ||
        pitch > 127 ||
        velocity < 1 ||
        velocity > 127 ||
        start < 0 ||
        duration < 1
      )
        throw Error('음높이, 시작 위치, 길이, 세기를 확인해 주세요.')
      if (offset + start + duration > limit) throw Error('추가할 음표가 프로젝트 길이 제한을 넘어요.')
      const id = uid()
      nextSelection.add(id)
      return { id, pitch, start: start + offset, duration, velocity, channel }
    })
  }
  function finish(tracks: Track[], trackId: string) {
    if (tracks.length > 256) throw Error('프로젝트에는 트랙을 256개까지 넣을 수 있어요.')
    if (tracks.reduce((sum, t) => sum + t.notes.length, 0) > MAX_NOTES)
      throw Error('프로젝트의 음표가 200,000개를 넘어요.')
    return { project: { ...project, tracks }, trackId, selection: nextSelection }
  }
  return { insert, finish, nextSelection }
}

function allocateTrack(tracks: Track[], input: Track, used: Set<number>) {
  const track = makeTrack(tracks, instrument(input), input.name)
  if (input.channel !== 9) {
    let channel = 0
    while (used.has(channel)) channel++
    if (channel >= 16) throw Error('사용 가능한 MIDI 채널이 없어요. 추가할 트랙 수를 줄여 주세요.')
    track.channel = channel
    used.add(channel)
  }
  return track
}

export function applySong(
  project: Project,
  song: Project,
  target: 'add' | 'replace',
  selection: Set<string>,
  cursor: number,
) {
  const selected = target === 'replace' ? selectedParts(project, selection) : undefined
  if (selected && selected.parts.length !== song.tracks.length)
    throw Error(
      `선택한 트랙 수(${selected.parts.length})와 입력한 트랙 수(${song.tracks.length})가 같아야 해요.`,
    )
  const { insert, finish } = prepareSong(project, song, selected?.origin ?? Math.round(cursor))
  const tracks = project.tracks.slice()
  let trackId: string
  if (selected) {
    trackId = selected.parts[0].track.id
    selected.parts.forEach(({ track, notes }, i) => {
      const channel = notes[0].channel ?? track.channel
      if (notes.some((n) => (n.channel ?? track.channel) !== channel))
        throw Error('한 트랙에 여러 채널이 선택됐어요. 채널별로 분리한 후 바꿔 주세요.')
      const keep = track.notes.filter((n) => !selection.has(n.id))
      tracks[tracks.indexOf(track)] = { ...track, notes: keep.concat(insert(song.tracks[i], channel)) }
    })
  } else {
    const used = occupiedChannels(project)
    for (const input of song.tracks) {
      const track = allocateTrack(tracks, input, used)
      track.notes = insert(input, track.channel)
      tracks.push(track)
    }
    trackId = tracks[project.tracks.length].id
  }
  return finish(tracks, trackId)
}

export function sectionSongProblem(project: Project, section: Section, song: Project, bars: number) {
  if (song.numerator !== project.numerator || song.denominator !== project.denominator)
    return `구간의 박자에 맞게 @time ${project.numerator}/${project.denominator}로 작성해 주세요.`
  const length = sectionBars(project, section)
  if (bars !== length)
    return `‘${section.name}’은 ${length}마디예요. 입력한 ${bars}마디를 ${length}마디로 맞춰 주세요.`
  if (song.tracks.some((t) => t.notes.some((n) => n.start + n.duration > section.end - section.start)))
    return `구간 끝을 넘는 음표가 있어요. ${(section.end - section.start) / project.ppq}박 이내로 줄여 주세요.`
  return ''
}

export function sectionPreviewRange(project: Project, section: Section, transitions: boolean) {
  const bar = transitions ? barTicks(project) : 0
  return {
    start: Math.max(0, section.start - bar),
    end: Math.min(endTick(project), section.end + bar),
  }
}

type SectionTarget = { source: 'arranger'; parts: string[] } | { source: 'ai'; layer: boolean }

// Both generators produce a score relative to beat zero. Only replace notes
// from the same generator, wholly contained in this section and still intact.
export function applySectionSong(
  project: Project,
  section: Section,
  song: Project,
  bars: number,
  target: SectionTarget,
) {
  const current = project.sections?.find((s) => s.id === section.id)
  if (!current || current.start !== section.start || current.end !== section.end)
    throw Error('구간이 변경됐어요. 다시 선택해 주세요.')
  const problem = sectionSongProblem(project, section, song, bars)
  if (problem) throw Error(problem)
  const { insert, finish, nextSelection } = prepareSong(project, song, section.start)
  const { source } = target
  const replace = source === 'arranger' || !target.layer
  const overlaps = (n: Note) => n.start < section.end && n.start + n.duration > section.start
  const emptied = new Set<string>()
  const retained = project.tracks.map((track) => {
    if (!replace || track.generated?.source !== source) return track
    const notes = track.notes.filter(
      (n) =>
        n.start < section.start ||
        n.start + n.duration > section.end ||
        !n.generated ||
        n.generated !== generatedSignature(n, section),
    )
    if (notes.length === track.notes.length) return track
    if (!notes.length) emptied.add(track.id)
    return { ...track, notes }
  })
  const claimed = new Set<string>()
  const lanes = song.tracks.map((input, i) => {
    const part = target.source === 'arranger' ? target.parts[i] : String(instrument(input))
    const lane = retained.find(
      (t) =>
        t.generated?.source === source &&
        t.generated.part === part &&
        instrument(t) === instrument(input) &&
        !claimed.has(t.id) &&
        (replace || !t.notes.some(overlaps)),
    )
    if (lane) claimed.add(lane.id)
    return { input, part, lane }
  })
  const tracks = retained.filter((t) => !emptied.has(t.id) || claimed.has(t.id))
  const used = occupiedChannels({ ...project, tracks })
  const preview = lanes.map(({ input, part, lane }) => {
    const track = lane ?? allocateTrack(tracks, input, used)
    const occupied = replace ? occupiedSlots(track.notes, section) : new Set<string>()
    const notes = insert(input, track.channel).filter((n) => {
      if (occupied.has(n.start + ':' + n.pitch)) {
        nextSelection.delete(n.id)
        return false
      }
      n.generated = generatedSignature(n, section)
      return true
    })
    const updated = { ...track, generated: { source, part }, notes: track.notes.concat(notes) }
    if (lane) tracks[tracks.indexOf(lane)] = updated
    else tracks.push(updated)
    return { ...updated, notes: updated.notes.filter(overlaps), muted: false, solo: false }
  })
  return { result: finish(tracks, preview[0].id), tracks: preview }
}
