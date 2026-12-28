import { barTicks, colors, type Project, type Section } from '@/core/model'
import { endTick } from '@/core/project'
import type { SectionInput } from '@/core/sections'

export function barRange(section: Section, bar: number) {
  const first = Math.floor(section.start / bar) + 1
  const last = Math.ceil(section.end / bar)
  return (first === last ? first : first + '–' + last) + '마디'
}

// Skip occupied measures when adding at a playhead inside an existing section.
export function freeRange(p: Project, position: number) {
  const bar = barTicks(p)
  let start = Math.floor(position / bar)
  let end = Infinity
  for (const section of p.sections ?? []) {
    if (section.start >= (start + 1) * bar) {
      end = Math.floor(section.start / bar)
      break
    }
    start = Math.max(start, Math.ceil(section.end / bar))
  }
  return { start: start + 1, count: Math.min(4, end - start) }
}

export function selectedRange(p: Project, selection: Set<string>) {
  if (!selection.size) return
  const bar = barTicks(p)
  let start = Infinity
  let end = 0
  for (const track of p.tracks)
    for (const note of track.notes)
      if (selection.has(note.id)) {
        start = Math.min(start, Math.floor(note.start / bar))
        end = Math.max(end, Math.ceil((note.start + note.duration) / bar))
      }
  if (end > start) return { start: start + 1, count: end - start }
}

// Each entry is one phrase. Repeated names share a color.
export const templates: Record<string, string[]> = {
  팝: ['인트로', '벌스', '프리코러스', '후렴', '벌스 2', '후렴', '브리지', '후렴', '아웃트로'],
  'K-POP': [
    '인트로',
    '벌스',
    '프리코러스',
    '후렴',
    '랩',
    '프리코러스',
    '후렴',
    '댄스 브레이크',
    '후렴',
    '아웃트로',
  ],
  EDM: ['인트로', '빌드업', '드롭', '브레이크', '빌드업', '드롭', '아웃트로'],
  'Lo-Fi': ['인트로', '테마 A', '테마 B', '테마 A', '아웃트로'],
  '게임 BGM': ['인트로', '루프 A', '루프 B', '전환', '루프 A', '엔딩'],
}

export function planSections(p: Project, template: string, size: number): SectionInput[] {
  if (!Number.isInteger(size) || size < 1 || size > 10000) return []
  const bar = barTicks(p)
  const names = templates[template]
  const length = names ? names.length * size : Math.round(endTick(p) / bar)
  if (length > 10000) return []
  return Array.from({ length: Math.ceil(length / size) }, (_, i) => ({
    name: names?.[i] ?? '구간 ' + (i + 1),
    start: Math.round(i * size * bar),
    end: Math.round(Math.min((i + 1) * size, length) * bar),
    color: colors[(names ? names.indexOf(names[i]) : i) % colors.length],
  }))
}
