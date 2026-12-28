import { generatedSignature } from './ai/generated'
import { type Slice, sliceMidi } from './midi/slice'
import { barTicks, colors, MAX_NOTES, uid, type Note, type Project, type Section } from './model'
import { isSectionArrangement } from './music/sectionArrangement'
import { scoreEnd } from './project'

export type SectionInput = Pick<Section, 'name' | 'start' | 'end'> & Partial<Section>

export function sectionBars(project: Project, section: Pick<Section, 'start' | 'end'>) {
  const bar = barTicks(project)
  const duration = section.end - section.start
  const nearest = Math.round(duration / bar)
  return Math.max(1, Math.round(nearest * bar) === duration ? nearest : Math.ceil(duration / bar))
}

function check(valid: unknown, message = '구간 정보가 올바르지 않습니다.'): asserts valid {
  if (!valid) throw new Error(message)
}

function tickLimit(p: Project) {
  return Math.min(0x0fffffff, Math.floor((500000 * p.ppq * 4) / p.denominator))
}

/** Validate saved data without inventing missing ids or accepting overlapping ranges. */
export function checkedSections(p: Project, sections: Section[]): Section[] {
  check(Array.isArray(sections) && sections.length <= 10000)
  const ids = new Set<string>()
  const tracks = new Set(p.tracks.map((t) => t.id))
  let last = 0
  return sections.map((s) => {
    check(s && typeof s.id === 'string' && s.id.length > 0 && s.id.length <= 128 && !ids.has(s.id))
    ids.add(s.id)
    check(typeof s.name === 'string')
    const name = s.name.replace(/\p{Cc}/gu, ' ').trim()
    check(name.length && name.length <= 64, '구간 이름은 1~64자로 입력하세요.')
    check(typeof s.color === 'string' && /^#[\da-f]{6}$/i.test(s.color))
    check(
      Number.isInteger(s.start) &&
        Number.isInteger(s.end) &&
        s.start >= 0 &&
        s.end > s.start &&
        s.end <= tickLimit(p),
      '구간의 시작과 끝을 확인하세요.',
    )
    check(s.start >= last, '다른 구간과 겹칠 수 없습니다.')
    last = s.end
    const section: Section = { id: s.id, name, color: s.color, start: s.start, end: s.end }
    if (s.arrangement !== undefined) {
      check(isSectionArrangement(s.arrangement), '구간 편곡 설정이 올바르지 않습니다.')
      section.arrangement = structuredClone(s.arrangement)
    }
    if (s.mix !== undefined) {
      check(s.mix && typeof s.mix === 'object' && !Array.isArray(s.mix))
      const entries = Object.entries(s.mix)
      check(entries.length <= 256)
      section.mix = Object.fromEntries(
        entries.flatMap(([id, mix]) => {
          check(
            mix &&
              typeof mix.muted === 'boolean' &&
              Number.isFinite(mix.volume) &&
              mix.volume >= 0 &&
              mix.volume <= 2,
          )
          return tracks.has(id) ? [[id, { muted: mix.muted, volume: mix.volume }]] : []
        }),
      )
    }
    return section
  })
}

export function sectionAt(p: Project, tick: number) {
  const sections = p.sections
  if (!sections || !Number.isFinite(tick)) return
  let low = 0,
    high = sections.length
  while (low < high) {
    const mid = (low + high) >>> 1
    const section = sections[mid]
    if (tick < section.start) high = mid
    else if (tick >= section.end) low = mid + 1
    else return section
  }
}

function getSection(p: Project, id: string) {
  const section = p.sections?.find((s) => s.id === id)
  check(section, '구간을 찾을 수 없습니다.')
  return section
}

export function replaceSections(p: Project, input: SectionInput[]): Project {
  const sections = checkedSections(
    p,
    input
      .map((s, i) => ({
        ...s,
        id: s.id ?? uid(),
        color: s.color ?? colors[i % colors.length],
      }))
      .sort((a, b) => a.start - b.start),
  )
  const next = { ...p }
  if (sections.length) next.sections = sections
  else delete next.sections
  return next
}

export function addSection(p: Project, input: SectionInput) {
  return replaceSections(p, [...(p.sections ?? []), input])
}

export function updateSection(p: Project, id: string, patch: Partial<Omit<Section, 'id'>>) {
  const section = getSection(p, id)
  const updated = { ...section, ...patch, id }
  const result = replaceSections(
    p,
    p.sections!.map((s) => (s === section ? updated : s)),
  )
  return section.start === updated.start ? result : transferGenerated(result, section, updated)
}

/** Erase the label and its settings only. The score, including source MIDI, stays intact. */
export function removeSection(p: Project, id: string) {
  const section = getSection(p, id)
  return replaceSections(
    p,
    p.sections!.filter((s) => s !== section),
  )
}

// Only a note that was still replaceable in its old section can become
// replaceable in the new one. Manual edits and boundary-crossing notes stay safe.
function transferGenerated(p: Project, from: Section, to: Section) {
  if (!p.tracks.some((t) => t.generated)) return p
  const start = Math.max(from.start, to.start),
    end = Math.min(from.end, to.end)
  const tracks = p.tracks.map((track) => {
    if (!track.generated) return track
    const notes = track.notes.map((n) => {
      if (n.start < start || n.start + n.duration > end || !n.generated) return n
      const generated = generatedSignature(n, to)
      if (n.generated === generatedSignature(n, from)) return { ...n, generated }
      // A manual move can accidentally match the new relative position.
      return n.generated === generated ? { ...n, generated: undefined } : n
    })
    return { ...track, notes }
  })
  return { ...p, tracks }
}

// The arranger repeats saved symbols when the section was resized.
export function chordRange(symbols: string[], count: number, offset = 0) {
  return Array.from(
    { length: count > 64 ? symbols.length : count },
    (_, i) => symbols[(i + offset) % symbols.length],
  )
}

export function splitSection(p: Project, id: string, tick: number, name?: string) {
  const section = getSection(p, id)
  check(tick > section.start && tick < section.end, '구간 안에서 나눌 위치를 선택하세요.')
  const first = { ...section, end: tick }
  const second = { ...section, id: uid(), start: tick, name: name ?? section.name }
  const settings = section.arrangement
  if (settings) {
    const left = sectionBars(p, first),
      right = sectionBars(p, second)
    const overlap = left + right - sectionBars(p, section)
    first.arrangement = { ...settings, symbols: chordRange(settings.symbols, left) }
    second.arrangement = { ...settings, symbols: chordRange(settings.symbols, right, left - overlap) }
  }
  const result = replaceSections(
    p,
    p.sections!.flatMap((s) => (s === section ? [first, second] : [s])),
  )
  return transferGenerated(result, section, second)
}

/** Keep the first section's identity and settings. */
export function mergeSections(p: Project, id: string) {
  const section = getSection(p, id)
  const next = p.sections![p.sections!.indexOf(section) + 1]
  check(next && section.end === next.start, '바로 이어지는 구간만 합칠 수 있습니다.')
  const merged = { ...section, end: next.end }
  const count = sectionBars(p, merged)
  if (section.arrangement && next.arrangement && count <= 64) {
    const first = chordRange(section.arrangement.symbols, sectionBars(p, section))
    const second = chordRange(next.arrangement.symbols, sectionBars(p, next))
    const overlap = first.length + second.length - count
    merged.arrangement = { ...section.arrangement, symbols: [...first, ...second.slice(overlap)] }
  }
  const result = replaceSections(
    p,
    p.sections!.filter((s) => s !== next).map((s) => (s === section ? merged : s)),
  )
  return transferGenerated(result, next, merged)
}

// Each time edit is a short list of source intervals in playback order.
// Using the same intervals for notes, automation and labels also moves gaps
// and completely silent tracks without inferring a length from note onsets.
type Range = [number, number]

function spliceTime(
  p: Project,
  ranges: Range[],
  length: number,
  options: { copy?: Section; name?: string; cut?: Section } = {},
): Project {
  let at = 0
  const slices: Slice[] = []
  const sections: Section[] = []
  for (const [start, end] of ranges) {
    if (start >= end) continue
    const offset = at - start
    slices.push({ start, end, offset })
    for (const s of p.sections!) {
      if (s.start < start || s.start >= end) continue
      const copy = options.copy === s && offset > 0
      sections.push({
        ...s,
        id: copy ? uid() : s.id,
        name: copy ? (options.name ?? s.name) : s.name,
        start: s.start + offset,
        end: s.end + offset,
      })
    }
    at += end - start
  }
  const next = replaceSections(p, sections)
  const copied = options.copy && sectionAt(next, options.copy.end)
  let count = 0
  next.tracks = p.tracks.map((track) => {
    const notes: Note[] = []
    for (const n of track.notes) {
      const stop = n.start + n.duration
      const { cut, copy } = options
      // A sustain spanning the entire deleted interval remains one note.
      if (cut && n.start < cut.start && stop > cut.end) {
        notes.push({ ...n, duration: n.duration - (cut.end - cut.start), sourceOrder: undefined })
        continue
      }
      for (const { start, end, offset } of slices) {
        if (n.start >= end || stop <= start) continue
        // Drum hits have no held portion to retrigger across a cut.
        if (n.start < start && (n.channel ?? track.channel) === 9) continue
        const from = Math.max(n.start, start)
        const clone = copy && offset > 0 && n.start < copy.end
        const fragment: Note = {
          ...n,
          id: clone || n.start < start ? uid() : n.id,
          start: from + offset,
          duration: Math.min(end, stop) - from,
          sourceOrder: undefined,
        }
        if (
          copy &&
          copied &&
          clone &&
          n.generated &&
          n.start >= copy.start &&
          stop <= copy.end &&
          n.generated === generatedSignature(n, copy)
        ) {
          fragment.generated = generatedSignature(fragment, copied)
        }
        check(fragment.start + fragment.duration <= tickLimit(p), '곡 길이 제한을 초과합니다.')
        notes.push(fragment)
      }
    }
    count += notes.length
    check(count <= MAX_NOTES, '음표 수 제한을 초과합니다.')
    return { ...track, notes: notes.sort((a, b) => a.start - b.start) }
  })
  if (p.source) sliceMidi(next, slices)
  // Do not turn playback padding into additional silence on each repetition
  // of a partial bar. The last note or section can represent the exact tail.
  delete next.minBars
  const duration = length / barTicks(next)
  const bars = scoreEnd(next) < length ? Math.ceil(duration) : Math.floor(duration)
  check(bars <= 10000 || scoreEnd(next) >= length, '빈 마디는 10,000마디까지만 저장할 수 있습니다.')
  if (bars && bars <= 10000) next.minBars = bars
  return next
}

export function duplicateSection(p: Project, id: string, name?: string) {
  const copy = getSection(p, id)
  // The copied interval joins the original tail continuously, even for held notes.
  return spliceTime(
    p,
    [
      [0, copy.end],
      [copy.start, Infinity],
    ],
    scoreEnd(p) + copy.end - copy.start,
    { copy, name },
  )
}

export function moveSection(p: Project, id: string, toIndex: number) {
  const section = getSection(p, id)
  const target = p.sections![toIndex]
  check(target, '이동할 위치를 확인하세요.')
  if (target === section) return p
  const { start, end } = section
  const ranges: Range[] =
    target.start < start
      ? [
          [0, target.start],
          [start, end],
          [target.start, start],
          [end, Infinity],
        ]
      : [
          [0, start],
          [end, target.end],
          [start, end],
          [target.end, Infinity],
        ]
  return spliceTime(p, ranges, scoreEnd(p))
}

export function deleteSectionTime(p: Project, id: string) {
  const cut = getSection(p, id)
  return spliceTime(
    p,
    [
      [0, cut.start],
      [cut.end, Infinity],
    ],
    scoreEnd(p) - (cut.end - cut.start),
    { cut },
  )
}

export function extractSection(p: Project, id: string) {
  const { start, end, name } = getSection(p, id)
  return { ...spliceTime(p, [[start, end]], end - start), name: p.name + ' - ' + name }
}
