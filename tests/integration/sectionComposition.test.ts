import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSong } from '@/core/ai/parse'
import { buildPrompt } from '@/core/ai/prompt'
import { applySectionSong, sectionPreviewRange, sectionSongProblem, songText } from '@/core/ai/transfer'
import { barTicks, type Project, type Section } from '@/core/model'
import {
  arrangeProject,
  isSectionArrangement,
  melodySource,
  type SectionArrangement,
} from '@/core/music/arrangement'
import { makeNote } from '@/core/music/note'
import { blank, copyNote, makeTrack } from '@/core/project'
import { checkedProject } from '@/core/projectFile'
import { duplicateSection, extractSection, moveSection, replaceSections } from '@/core/sections'
import { defaults } from '@/features/ai/options'

const settings: SectionArrangement = {
  symbols: ['Am7', 'G/B'],
  root: 9,
  mode: 'minor',
  smooth: true,
  flavor: 'jazz',
  parts: ['keys', 'bass', 'drums'],
  density: 50,
  swing: 85,
  variation: 2,
}

function composition() {
  const p = blank()
  const bar = barTicks(p)
  return replaceSections(
    p,
    ['Intro', 'Verse', 'Chorus'].map((name, i) => ({
      name,
      start: i * 2 * bar,
      end: (i + 1) * 2 * bar,
    })),
  )
}

function arrange(p: Project, index = 1, patch: Partial<SectionArrangement> = {}) {
  return arrangeProject(p, { ...settings, start: 0, ...patch }, p.sections![index])
}

test('section backing is bounded, recalls chords and reuses generated instruments across sections', () => {
  const p = composition()
  const [intro, verse] = p.sections!
  const held = makeNote(71, verse.start - 120, 360, 90)
  const outside = makeNote(65, verse.end, 120, 90)
  p.tracks[0].notes = [held, outside]
  assert.deepEqual(
    melodySource(p.tracks[0], new Set([held.id, outside.id]), 0, barTicks(p), verse).selection,
    [held],
  )
  const snapshot = structuredClone(p)
  const { result, tracks, end } = arrange(p)
  assert.deepEqual(p, snapshot)
  assert.equal(end, verse.end)
  assert.ok(
    tracks.every((t) => t.notes.every((n) => n.start >= verse.start && n.start + n.duration <= end)),
  )
  const restored = checkedProject(JSON.parse(JSON.stringify(result.project)))
  assert.deepEqual(restored.sections![1].arrangement, settings)
  assert.equal(restored.sections![0].arrangement, undefined)
  const withIntro = arrange(restored, 0, { symbols: ['C', 'F'] }).result.project
  assert.equal(withIntro.tracks.length, 4)
  assert.equal(withIntro.tracks[0].notes.length, 2)
  const regenerated = arrange(withIntro, 1, { parts: ['bass'] }).result.project
  for (const track of withIntro.tracks.slice(1)) {
    const next = regenerated.tracks.find((t) => t.id === track.id)!
    assert.deepEqual(
      next.notes.filter((n) => n.start < intro.end),
      track.notes.filter((n) => n.start < intro.end),
    )
    assert.equal(
      next.notes.some((n) => n.start >= verse.start),
      track.generated?.part === 'bass',
    )
  }
  assert.throws(() => arrange(p, 1, { symbols: ['C'] }), /2개/)
  assert.equal(isSectionArrangement({ ...settings, symbols: ['bad'] }), false)
  assert.equal(isSectionArrangement({ ...settings, parts: ['bass', 'bass'] }), false)
})

test('manual additions, edits, and note copies survive regeneration without doubling edited notes', () => {
  const first = arrange(composition()).result.project
  const track = first.tracks[1]
  const count = track.notes.length
  const [pitch, timing, volume, original] = track.notes
  pitch.pitch += 1
  timing.start += 30
  volume.velocity -= 1
  const extra = makeNote(90, pitch.start + 4, 42, 120)
  const copy = copyNote(original, 10)
  track.notes.push(extra, copy)
  const snapshot = structuredClone(first)
  const next = arrange(first).result.project
  assert.deepEqual(first, snapshot)
  assert.equal(next.tracks.length, first.tracks.length)
  assert.equal(next.tracks[1].id, track.id)
  assert.equal(next.tracks[1].notes.length, count + 2)
  for (const n of [pitch, timing, volume, extra, copy]) assert.ok(next.tracks[1].notes.includes(n))
  assert.ok(!next.tracks[1].notes.includes(original))
})

test('regeneration after section duplication, reordering and backup affects only the copied passage', () => {
  const first = arrange(composition()).result.project
  const doubled = duplicateSection(first, first.sections![1].id)
  const moved = moveSection(doubled, doubled.sections![2].id, 0)
  const restored = checkedProject(JSON.parse(JSON.stringify(moved)))
  const next = arrange(restored, 0, { parts: ['strings'] }).result.project
  const copy = restored.sections![0]
  for (const track of next.tracks.slice(1)) {
    assert.equal(
      track.notes.some((n) => n.start < copy.end),
      track.generated!.part === 'strings',
    )
  }
  assert.equal(next.tracks[1].notes.length, first.tracks[1].notes.length)
})

test('AI prompts specify neighbors, harmony, beat zero and the real meter in both languages', () => {
  const p = arrange(composition()).result.project
  const section = p.sections![1]
  const opts = { ...defaults(p, section), bars: '8', meter: '3/4', bpm: '66' }
  const prompt = buildPrompt(opts, '', { project: p, section })
  for (const word of [
    '이전 구간 — Intro',
    '다음 구간 — Chorus',
    'Verse (2마디)',
    'Am7 | G/B',
    '첫 박은 0',
    '4 × 2 = 8',
    'BPM — 120',
    '조성 — A Minor',
  ])
    assert.ok(prompt.includes(word), word)
  const text = songText(extractSection(p, section.id))
  const english = buildPrompt({ ...opts, language: 'en' }, text, { project: p, section })
  assert.match(english, /Target section — Verse \(2 bars\)/)
  assert.match(english, /Start at beat 0/)
  assert.ok(english.includes(text))
  assert.equal(opts.bars, '8')
})

function importAI(p: Project, section: Section, raw: string, layer = false) {
  const song = parseSong(raw, p)
  return applySectionSong(p, section, song.project, song.bars, { source: 'ai', layer }).result.project
}

test('AI updates only its own section material, layers on request and checks length before applying', () => {
  const p = arrange(composition()).result.project
  const [intro, verse] = p.sections!
  const song = '@track Piano\nR:2 E4:2 | G4:1'
  const ai = importAI(p, verse, song)
  assert.deepEqual(ai.tracks.slice(0, p.tracks.length), p.tracks)
  const track = ai.tracks.at(-1)!
  assert.equal(track.notes[0].start, verse.start + 960)
  track.notes[0].velocity = 44
  const updated = importAI(ai, verse, song)
  assert.equal(updated.tracks.at(-1)!.notes.length, 2)
  assert.equal(updated.tracks.at(-1)!.notes[0].velocity, 44)
  assert.equal(importAI(updated, intro, song).tracks.length, updated.tracks.length)
  assert.equal(importAI(updated, verse, song, true).tracks.length, updated.tracks.length + 1)
  assert.throws(() => importAI(ai, verse, 'C4:1'), /2마디/)
  assert.throws(() => importAI(ai, verse, '@time 3/4\nC4:2. | E4:2.'), /@time 4\/4/)
  assert.throws(() => importAI(ai, { ...verse, end: verse.end + 1 }, song), /변경/)
  assert.match(
    sectionSongProblem(p, { ...verse, end: verse.end - 1 }, parseSong(song, p).project, 2),
    /넘는/,
  )
})

test('refreshing the same backing needs no spare MIDI channels', () => {
  const first = arrange(composition()).result.project
  while (first.tracks.length < 16) first.tracks.push(makeTrack(first.tracks, 0))
  assert.equal(arrange(first).result.project.tracks.length, 16)
  assert.throws(() => arrange(first, 1, { parts: [...settings.parts, 'guitar'] }), /채널/)
})

test('AI transition preview adds one measure on each available side without moving the import', () => {
  const p = composition()
  const [intro, verse, chorus] = p.sections!
  const bar = barTicks(p)
  assert.deepEqual(sectionPreviewRange(p, verse, false), { start: verse.start, end: verse.end })
  assert.deepEqual(sectionPreviewRange(p, verse, true), {
    start: verse.start - bar,
    end: verse.end + bar,
  })
  assert.equal(sectionPreviewRange(p, intro, true).start, 0)
  assert.equal(sectionPreviewRange(p, chorus, true).end, chorus.end)
})
