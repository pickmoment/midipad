import { barTicks, type Project } from '../model'
import { instruments, makeTrack } from '../project'
import { checked, normalize, semitones } from '../music/chords'
import { makeNote } from '../music/note'
import { parsePhrase, phraseLimit } from '../music/parser'
import { mod12 } from '../music/scales'

export const songLimits = {
  tracks: 32,
  phraseNotes: phraseLimit,
  notes: 50_000,
  bars: 10_000,
  chars: 2_000_000,
}
type Key = { root: number; mode: 'major' | 'minor' }
type Block = { name: string; program: number; body: string[]; exact: string[]; measures: string[] }

const programs = new Map<string, number>([
  ...Object.entries(instruments).map(([n, name]) => [name.toLowerCase(), +n] as const),
  ['piano', 0],
  ['acoustic piano', 0],
  ['acoustic grand piano', 0],
  ['피아노', 0],
  ['rhodes', 4],
  ['bass', 33],
  ['electric bass', 33],
  ['electric bass (finger)', 33],
  ['베이스', 33],
  ['acoustic bass', 32],
  ['drums', -1],
  ['drum', -1],
  ['drumkit', -1],
  ['percussion', -1],
  ['드럼', -1],
  ['guitar', 24],
  ['기타', 24],
  ['string ensemble', 48],
  ['string ensemble 1', 48],
  ['sax', 65],
  ['saxophone', 65],
  ['synth lead', 81],
  ['lead', 81],
  ['pad', 89],
  ['synth pad', 89],
])

function instrumentNumber(name: string) {
  const gm = /^gm\s*(\d+)$/i.exec(name)
  if (gm && +gm[1] >= 1 && +gm[1] <= 128) return +gm[1] - 1
  const n = programs.get(name.toLowerCase().replace(/\s+/g, ' '))
  if (n === undefined)
    throw Error(`악기 “${name.slice(0, 60)}”를 찾지 못했어요. 악기 이름이나 GM 1~128을 사용하세요.`)
  return n
}

// Only discard wrapper sentences outside the score. Anything that resembles
// a note, directive or bar remains visible to the syntax checker.
function wrapper(raw: string) {
  const s = raw.trim()
  if (!s) return true
  if (s.length > 512 || /[@|[\]]|:\d|\b[A-Za-z][b#]?-?\d/.test(s)) return false
  return (
    /^(?:here\b|sure\b|enjoy\b|hope\b|i\b|feel free\b|let me know\b|you can\b|this\b|the following\b|below\b|note:|요청|여기|아래|다음은|물론|좋아|필요|즐거|참고|원하|이 악보|이 곡|위 악보|위 곡|복사|설명)/i.test(
      s,
    ) || /[가-힣]{2,}(?:니다|세요|어요|아요|해요|이에요|예요)[.!~ ]*$/.test(s)
  )
}

function extract(text: string) {
  if (text.length > songLimits.chars) throw Error('입력은 200만 자까지 가능해요.')
  const chunks: string[][] = []
  let fence = ''
  for (const line of text.split(/\r?\n/)) {
    const delimiter = line.trimStart().slice(0, 3)
    if (fence) {
      if (delimiter === fence) fence = ''
      else chunks.at(-1)!.push(line)
    } else if (delimiter === '```' || delimiter === '~~~') {
      fence = delimiter
      chunks.push([])
    }
  }
  if (!chunks.length) {
    const lines = text.split(/\r?\n/)
    const first = lines.findIndex((line) => /^\s*@(title|track|time|key|bpm)\b/i.test(line))
    if (first < 0) return text
    let start = 0,
      end = lines.length
    while (start < first && wrapper(lines[start])) start++
    while (end > first + 1 && wrapper(lines[end - 1])) end--
    return lines.slice(start, end).join('\n')
  }
  const candidates = chunks.filter((c) =>
    c.some((line) => /^\s*@(title|track|time|key|bpm|note)\b/i.test(line)),
  )
  return (candidates.length ? candidates : chunks).map((c) => c.join('\n')).join('\n')
}

function readBlocks(text: string, project: Project) {
  const blocks: Block[] = []
  const metadata: string[] = []
  const seen = new Set<string>()
  let key: Key | undefined
  function start(name: string) {
    if (blocks.length >= songLimits.tracks) throw Error('한 번에 32개 트랙까지 입력할 수 있어요.')
    if (!name || name.length > 255) throw Error('@track 악기 이름을 확인하세요.')
    const program = instrumentNumber(name)
    const block: Block = { name, program, body: [], exact: [], measures: [] }
    blocks.push(block)
    return block
  }
  for (const raw of extract(text).split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('//') || line.startsWith('#')) continue
    const match = /^@(\S+)\s*(.*)$/.exec(line)
    const tag = match?.[1].toLowerCase()
    const value = match?.[2].trim() ?? ''
    if (tag === 'track') {
      start(value)
      continue
    }
    if (!tag || tag === 'note') {
      if (tag && !blocks.length) throw Error('@note 앞에 @track 악기 이름을 입력하세요.')
      const block = blocks.at(-1) ?? start('Grand Piano')
      if (tag) block.exact.push(value)
      else block.body.push(line)
      if (block.body.length && block.exact.length)
        throw Error(`${block.name} 트랙에서는 @note와 일반 악보를 섞을 수 없어요.`)
      continue
    }
    if (seen.has(tag)) throw Error(`@${tag}은 한 번만 지정하세요.`)
    seen.add(tag)
    metadata.push(line)
    switch (tag) {
      case 'title':
        if (!value || value.length > 255) throw Error('@title에 1~255자 제목을 입력하세요.')
        project.name = value
        break
      case 'bpm':
        if (!/^\d+(?:\.\d+)?$/.test(value) || +value < 3.57 || +value > 2000)
          throw Error('@bpm은 3.57~2000으로 입력하세요.')
        project.bpm = +value
        break
      case 'time': {
        const time = /^(\d+)\s*\/\s*(1|2|4|8|16|32|64|128)$/.exec(value)
        if (!time || +time[1] < 1 || +time[1] > 255) throw Error('@time 박자를 확인하세요. 예) 4/4, 6/8')
        project.numerator = +time[1]
        project.denominator = +time[2]
        break
      }
      case 'key': {
        const scale = /^([a-g])([#b]?)\s+(major|minor)$/i.exec(normalize(value))
        if (!scale) throw Error('@key 조성을 확인하세요. 예) C Major, Bb Minor')
        key = {
          root: mod12(semitones(scale[1], scale[2].toLowerCase())),
          mode: scale[3].toLowerCase() === 'minor' ? 'minor' : 'major',
        }
        project.keyName =
          scale[1].toUpperCase() + scale[2].toLowerCase() + (key.mode === 'major' ? ' Major' : ' Minor')
        break
      }
      default:
        throw Error(`지원하지 않는 항목이에요. @${tag.slice(0, 40)}`)
    }
  }
  if (!blocks.length) throw Error('악보나 @track을 입력해 주세요.')
  return { blocks, metadata, key }
}

function beats(text: string, ppq: number) {
  const fraction = /^(\d+)(?:\/(\d+))?$/.exec(text)
  if (!fraction) throw Error('시작과 길이는 4분음표 기준 정수 또는 분수로 입력하세요.')
  const numerator = +fraction[1] * ppq,
    denominator = Number(fraction[2] ?? 1)
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || !denominator)
    throw Error('분수의 범위나 분모를 확인하세요.')
  return Math.round(numerator / denominator)
}

function exactNote(line: string, ppq: number) {
  const fields = normalize(line).split(/\s+/)
  const pitch = /^([A-Ga-g])([b#]?)(-1|\d)$/.exec(fields[0])
  if (fields.length !== 4 || !pitch) throw Error('@note 형식을 확인하세요. 예) @note C4 0 1/2 90')
  const start = beats(fields[1], ppq),
    duration = beats(fields[2], ppq)
  if (!duration) throw Error('음 길이는 1틱 이상이어야 해요.')
  if (!/^\d+$/.test(fields[3]) || +fields[3] < 1 || +fields[3] > 127)
    throw Error('음 세기는 1~127로 입력하세요.')
  return makeNote(
    checked((+pitch[3] + 1) * 12 + semitones(pitch[1], pitch[2])),
    start,
    duration,
    +fields[3],
  )
}

// The shortest dotted duration (:128.) can leave a 1/256-note gap.
// Use whole units here so odd PPQs and dotted lengths stay exact.
function rests(ticks: number, ppq: number) {
  let units = Math.round((ticks * 64) / ppq)
  const result: string[] = []
  for (let divisor = 1; units > 0; divisor *= 2) {
    const size = 256 / divisor
    while (units >= size) {
      result.push('R:' + divisor)
      units -= size
    }
  }
  return result.join(' ')
}

export function parseSong(text: string, defaults: Project) {
  const { ppq, bpm, numerator, denominator } = defaults
  const project: Project = { name: 'Untitled', ppq, bpm, numerator, denominator, tracks: [] }
  const { blocks, metadata, key } = readBlocks(text, project)
  const bar = barTicks(project)
  const limit = Math.min(0xfffffff, Math.floor((500000 * ppq * 4) / project.denominator))
  const warnings: string[] = []
  let bars = 0,
    total = 0
  for (const [index, block] of blocks.entries()) {
    const track = makeTrack(project.tracks, block.program, block.name)
    project.tracks.push(track)
    let position = 1
    const where = () => `${index + 1}번 트랙 ${track.name} · ${position}마디`
    try {
      if (block.exact.length) {
        if (block.exact.length + total > songLimits.notes)
          throw Error('전체 음표는 50,000개까지 입력할 수 있어요.')
        for (const [i, line] of block.exact.entries()) {
          let note
          try {
            note = exactNote(line, ppq)
          } catch (e) {
            throw Error(`@note ${i + 1}행 · ${(e as Error).message}`)
          }
          position = Math.floor(note.start / bar) + 1
          const end = note.start + note.duration
          if (end > limit) throw Error('음표가 허용 시간을 벗어났어요.')
          bars = Math.max(bars, Math.ceil(end / bar))
          track.notes.push(note)
        }
      } else {
        if (!block.body.length) throw Error('음표 또는 쉼표를 입력하세요.')
        const phrase = block.body.join('\n').replace(/\|\n\|/g, '|')
        if (phrase.length > 500000) throw Error('일반 악보가 너무 길어요.')
        track.notes = parsePhrase(phrase, ppq, ppq, 0, 96, bar, {
          begin: (i) => {
            position = i + 1
            if (position > songLimits.bars) throw Error('한 트랙은 10,000마디까지 입력할 수 있어요.')
          },
          end(tokens, duration) {
            if (duration > bar)
              throw Error(
                `한 마디 길이를 초과했어요. ${duration / ppq}박 / ${bar / ppq}박 (4분음표 기준)`,
              )
            if (duration < bar) {
              if (warnings.length >= 10000) throw Error('보정할 마디가 너무 많아요. 구간을 줄여 주세요.')
              const padding = rests(bar - duration, ppq)
              warnings.push(`${where()} · 길이가 짧아 ${padding} 쉼표가 필요해요.`)
              tokens.push(padding)
            }
            block.measures.push(tokens.join(' '))
          },
        }).notes
        if (!track.notes.length) throw Error('트랙에 소리 나는 음표를 한 개 이상 넣어 주세요.')
        bars = Math.max(bars, block.measures.length)
      }
      total += track.notes.length
      if (total > songLimits.notes) throw Error('전체 음표는 50,000개까지 입력할 수 있어요.')
      if (bars > songLimits.bars || bars * bar > limit)
        throw Error('악보가 너무 길어요. 마디 수와 박자를 줄여 주세요.')
    } catch (e) {
      throw Error(`${where()} · ${(e as Error).message.slice(0, 240)}`)
    }
  }
  for (const [index, block] of blocks.entries()) {
    if (block.exact.length || block.measures.length === bars) continue
    warnings.push(
      `${index + 1}번 트랙 ${block.name} · ${block.measures.length + 1}마디부터 ${bars - block.measures.length}마디가 부족해요.`,
    )
    const rest = rests(bar, ppq)
    // Adding a second measure changes the implicit duration of lone tokens.
    // Keep the original quarter-note default for a group such as [C4 E4:1].
    if (block.measures.length === 1) {
      block.measures[0] = block.measures[0].replace(/^(\[[^\]]+\])(@\d+)?$/, '$1:4$2')
    }
    while (block.measures.length < bars) block.measures.push(rest)
  }
  let corrected: string | undefined
  if (warnings.length) {
    const sections = [...metadata]
    let length = metadata.join('\n').length
    for (const block of blocks) {
      if (block.measures.reduce((size, m) => size + m.length + 3, 0) > 500000)
        throw Error('보정할 악보가 너무 길어요. 마디 수를 줄여 주세요.')
      const body = block.exact.length
        ? block.exact.map((line) => '@note ' + line).join('\n')
        : block.measures.join(' | ')
      const section = '@track ' + block.name + '\n' + body
      length += section.length + 1
      if (length > songLimits.chars) throw Error('보정한 악보가 너무 길어요. 마디 수를 줄여 주세요.')
      sections.push(section)
    }
    corrected = sections.join('\n')
  }
  if (project.tracks.every((t) => t.notes.every((n) => n.start + n.duration <= (bars - 1) * bar)))
    project.minBars = bars
  return { project, bars, key, warnings, corrected }
}
