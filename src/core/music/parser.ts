import type { Note } from '../model'
import { chordPitches, semitones, checked, normalize } from './chords'
import { syllables } from './scales'
import { makeNote } from './note'
const phraseLimit = 10000

// Expand repeated sections as tokens, keeping bracketed voices together.
// A section spanning bars starts a fresh measure on each repetition.
function phraseTokens(text: string) {
  const input = normalize(text).match(/\[[^[\]()|*]*\][^\s,()[\]|*]*|[()[\]|*]|[^\s,()[\]|*]+/gu) ?? []
  let pos = 0
  function sequence(depth: number): string[] {
    if (depth > 8) throw Error('반복 구간은 8단계까지 겹칠 수 있어요.')
    const out: string[] = []
    while (pos < input.length && input[pos] !== ')') {
      const token = input[pos++]
      if (token === '(') {
        const body = sequence(depth + 1)
        if (input[pos++] !== ')') throw Error('반복할 구간을 닫아 주세요. (도 레 미)*2')
        if (!body.some((t) => t !== '|')) throw Error('괄호 안에 반복할 음을 입력하세요.')
        const count = input[pos++] === '*' ? input[pos++] : ''
        if (!/^\d+$/.test(count) || +count < 1 || +count > 128)
          throw Error('반복 횟수는 1~128로 입력하세요. (도 레 미)*2')
        const separate = body.includes('|') && body[0] !== '|' && body.at(-1) !== '|'
        for (let i = 0; i < +count; i++) {
          if (i && separate) out.push('|')
          if (out.length + body.length > phraseLimit)
            throw Error('반복 구간이 너무 길어요. 횟수를 줄여 주세요.')
          out.push(...body)
        }
      } else if (token === '[' || token === ']') {
        throw Error('동시에 연주할 음을 대괄호로 묶어 주세요. [도 미 솔]')
      } else if (token === '*') {
        throw Error('반복할 구간을 소괄호로 묶어 주세요. (도 레 미)*2')
      } else if (token.startsWith('[')) {
        out.push(token)
      } else {
        out.push(...splitSyllables(token))
      }
    }
    return out
  }
  const tokens = sequence(0)
  if (pos < input.length) throw Error('여는 소괄호가 빠졌어요.')
  if (tokens[0] === '|') tokens.shift()
  if (tokens.at(-1) === '|') tokens.pop()
  return tokens
}

function splitSyllables(text: string) {
  return text
    .replace(/([도레미파솔라시쉼])/g, ' $1')
    .split(/[\s,]+/)
    .filter(Boolean)
}

function readSymbol(token: string, ppq: number) {
  const [body, strength, ...extra] = token.split('@')
  if (
    strength !== undefined &&
    (extra.length || !/^\d+$/.test(strength) || +strength < 1 || +strength > 127)
  )
    throw Error('음 세기는 1~127로 입력하세요. C4:4@80')
  const parsed = body.match(/^([^:]*)(?::(1|2|4|8|16|32|64|128)(\.)?)?$/)
  if (!parsed) throw Error('음 길이를 확인해 주세요. C4:8 또는 R:4.')
  const [, name, divisor, dot] = parsed
  return {
    name,
    length: divisor ? ((ppq * 4) / Number(divisor)) * (dot ? 1.5 : 1) : undefined,
    velocity: strength === undefined ? undefined : +strength,
  }
}

function pitchesFor(name: string, chordMode: boolean) {
  const pitch = name.match(/^([A-Ga-g도레미파솔라시])([b#]?)(-1|\d)?$/)
  if (pitch && (syllables.includes(pitch[1]) || (pitch[3] && !(chordMode && /[79]/.test(pitch[3])))))
    return [checked((Number(pitch[3] ?? 4) + 1) * 12 + semitones(pitch[1], pitch[2]))]
  return chordPitches(name)
}

const isRest = (name: string) => /^(r|쉼|\.)$/i.test(name)

export function parsePhrase(
  text: string,
  ppq: number,
  step: number,
  start = 0,
  velocity = 96,
  bar = ppq * 4,
) {
  const measures: string[][] = [[]]
  for (const token of phraseTokens(text)) {
    if (token === '|') measures.push([])
    else measures.at(-1)!.push(token)
  }
  // G7 is a dominant chord in a progression, an octave-7 pitch in a melody.
  const symbols = measures.flat().map((token) => token.split(/[:@]/, 1)[0])
  const chordMode =
    symbols.some((s) => /^[A-Ga-g]/.test(s) && !/^[A-Ga-g][b#]?(-1|\d)$/.test(s)) ||
    (measures.length > 1 && symbols.every((s) => /^[A-Ga-g][b#]?[79]$/.test(s)))
  const notes: Note[] = []
  let last: Note[] = []
  let tick = start
  for (const [index, measure] of measures.entries()) {
    const boundary = tick + bar
    const fallback = measure.length === 1 && (measures.length > 1 || chordMode) ? bar : step
    for (const token of measure) {
      const group = token.startsWith('[')
      const close = token.indexOf(']')
      const outer = readSymbol(group ? token.slice(close + 1) : token, ppq)
      if (group && outer.name) throw Error('대괄호 뒤에는 길이와 세기만 붙일 수 있어요. [도 미 솔]:4@80')
      const length = outer.length ?? fallback
      if (!group && (outer.name === '-' || isRest(outer.name))) {
        if (outer.velocity !== undefined) throw Error('쉼표와 연장 기호에는 음 세기를 지정할 수 없어요.')
        tick += length
        if (outer.name === '-') {
          for (const n of last) n.duration = Math.max(1, Math.round(tick) - n.start)
        } else last = []
        continue
      }

      const voices = group
        ? splitSyllables(token.slice(1, close)).map((v) => readSymbol(v, ppq))
        : [outer]
      if (!voices.length) throw Error('대괄호 안에 동시에 연주할 음을 입력하세요.')
      const onset = Math.round(tick)
      const sounding = new Set<number>()
      let longest = 0
      last = []
      for (const voice of voices) {
        if (!voice.name || voice.name === '-' || isRest(voice.name))
          throw Error('대괄호 안에는 음표나 코드만 넣어 주세요.')
        const duration = voice.length ?? length
        const strength = voice.velocity ?? outer.velocity ?? velocity
        longest = Math.max(longest, duration)
        for (const pitch of pitchesFor(voice.name, !group && chordMode)) {
          if (sounding.has(pitch)) throw Error('같은 음높이가 대괄호 안에 두 번 들어갔어요.')
          sounding.add(pitch)
          if (notes.length >= phraseLimit) throw Error('한 번에 10,000개까지 입력할 수 있어요.')
          // Round absolute boundaries so repeated fractional lengths never drift.
          const note = makeNote(pitch, onset, Math.max(1, Math.round(tick + duration) - onset), strength)
          last.push(note)
          notes.push(note)
        }
      }
      tick += longest
      // A tie only extends voices still sounding at the group boundary.
      last = last.filter((n) => n.start + n.duration === Math.round(tick))
    }
    if (tick < boundary) last = []
    if (index < measures.length - 1) tick = Math.max(tick, boundary)
  }
  if (!notes.length) throw Error('음표나 코드를 입력해 주세요.')
  return { notes, end: Math.round(tick) }
}

export function parseText(...args: Parameters<typeof parsePhrase>): Note[] {
  return parsePhrase(...args).notes
}
