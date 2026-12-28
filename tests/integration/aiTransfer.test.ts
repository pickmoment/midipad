import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSong } from '@/core/ai/parse'
import { applySong, songText } from '@/core/ai/transfer'
import { makeNote } from '@/core/music/note'
import { blank, makeTrack, endTick } from '@/core/project'
import { checkedProject } from '@/core/projectFile'
import type { Project } from '@/core/model'

function duet() {
  const p = blank()
  p.name = '밤 산책'
  p.tracks[0].notes = [
    makeNote(64, 480, 240, 71),
    makeNote(60, 480, 480, 80),
    makeNote(67, 1440, 960, 92),
  ]
  const drum = makeTrack(p.tracks, -1)
  drum.notes.push(makeNote(36, 1920, 120, 88))
  p.tracks.push(drum)
  return p
}

function parts(p: Project) {
  return p.tracks.map((t) => ({
    program: t.channel === 9 ? -1 : t.program,
    notes: t.notes
      .map((n) => [n.start, n.pitch, n.duration, n.velocity])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]),
  }))
}

test('song text round-trips rests, chords, ties, drum hits and metadata without mutating the project', () => {
  const p = duet()
  const snapshot = structuredClone(p)
  const text = songText(p, undefined, 'C Major')
  assert.match(text, /^@title 밤 산책\n@bpm 120\n@time 4\/4\n@key C Major/)
  assert.ok(text.includes('@track Grand Piano\nR:4 [C4:4@80 E4:8@71] R:4 G4:4@92 | -:4'))
  assert.ok(text.includes('@track Drum Kit\nR:1 | C2:16@88'))
  const song = parseSong(text, blank())
  assert.deepEqual(song.warnings, [])
  assert.equal(song.project.name, p.name)
  assert.deepEqual(parts(song.project), parts(p))
  assert.deepEqual(p, snapshot)
})

test('backup and text preserve an explicit key and trailing measures of silence', () => {
  const { project } = parseSong('@key Bb Minor\n@track Piano\nC4:1 | R:1 | R:1', blank())
  const restored = checkedProject(JSON.parse(JSON.stringify(project)))
  assert.equal(endTick(restored), 3 * 4 * project.ppq)
  const text = songText(restored)
  assert.match(text, /@key Bb Minor/)
  assert.equal(parseSong(text, blank()).bars, 3)
})

test('selection export uses one shared time origin, excludes silent tracks and distinguishes missing selection', () => {
  const p = duet()
  p.tracks.push(makeTrack(p.tracks, 40))
  const chosen = new Set([p.tracks[0].notes[2].id, p.tracks[1].notes[0].id])
  const text = songText(p, chosen)
  assert.ok(!text.includes('Violin'))
  const { project } = parseSong(text, p)
  assert.deepEqual(
    project.tracks.map((t) => t.notes.map((n) => n.start)),
    [[0], [480]],
  )
  assert.throws(() => songText(p, new Set()), /선택/)
  assert.throws(() => songText(blank()), /음표/)
  assert.throws(() => songText(p, new Set(['missing'])), /선택/)
})

test('overlap and unquantized timing use exact quarter-note fractions and one-based GM programs', () => {
  const p = blank()
  p.tracks[0].program = 127
  p.tracks[0].notes = [makeNote(60, 0, 240, 90), makeNote(62, 17, 80, 91), makeNote(0, 480, 240, 92)]
  const text = songText(p)
  assert.ok(
    text.includes('@track GM 128\n@note C4 0 1/2 90\n@note D4 17/480 1/6 91\n@note C-1 1 1/2 92'),
  )
  assert.deepEqual(parts(parseSong(text, p).project), parts(p))
})

test('single-voice high octaves remain pitches across bars, not dominant chords', () => {
  const p = blank()
  p.tracks[0].notes = [makeNote(103, 0, 1920, 80), makeNote(127, 1920, 1920, 110)]
  assert.deepEqual(parts(parseSong(songText(p), p).project), parts(p))
})

test('adding allocates unused channels and fresh IDs, preserves the project timeline and offsets from cursor', () => {
  const p = blank()
  p.tracks[0].notes = [{ ...makeNote(40, 0, 100, 100), channel: 1 }]
  const incoming = duet()
  incoming.bpm = 92
  incoming.numerator = 3
  const before = structuredClone(incoming)
  const result = applySong(p, incoming, 'add', new Set(), 240)
  assert.equal(result.project.bpm, p.bpm)
  assert.equal(result.project.numerator, p.numerator)
  assert.equal(result.project.tracks[0], p.tracks[0])
  assert.equal(result.trackId, result.project.tracks[1].id)
  assert.deepEqual(
    result.project.tracks.map((t) => t.channel),
    [0, 2, 9],
  )
  assert.equal(result.project.tracks[1].notes[0].start, 720)
  assert.equal(result.project.tracks[2].notes[0].start, 2160)
  assert.equal(result.selection.size, 4)
  assert.ok(!result.selection.has(incoming.tracks[0].notes[0].id))
  assert.deepEqual(incoming, before)
  assert.equal(p.tracks.length, 1)
})

test('replacement matches project order, retains instruments and only replaces selected notes', () => {
  const p = duet()
  p.tracks[0].program = 24
  const original = structuredClone(p)
  const chosen = new Set([p.tracks[1].notes[0].id, p.tracks[0].notes[2].id])
  const incoming = duet()
  const result = applySong(p, incoming, 'replace', chosen, 9000)
  assert.equal(result.trackId, p.tracks[0].id)
  assert.equal(result.project.tracks[0].program, 24)
  assert.equal(result.project.tracks[0].notes[0], p.tracks[0].notes[0])
  assert.equal(result.project.tracks[0].notes[2].start, 1920)
  assert.equal(result.project.tracks[1].notes[0].start, 3360)
  assert.equal(result.selection.size, 4)
  assert.ok(result.project.tracks.every((t) => t.notes.every((n) => !chosen.has(n.id))))
  assert.deepEqual(p, original)
  assert.throws(() => applySong(p, incoming, 'replace', new Set(), 0), /선택/)
  assert.throws(
    () => applySong(p, incoming, 'replace', new Set([p.tracks[0].notes[0].id]), 0),
    /트랙 수/,
  )
})

test('transfer rejects unreachable channels, incompatible resolutions and oversized output', () => {
  const p = blank()
  const song = duet()
  assert.throws(() => applySong(p, { ...song, ppq: 960 }, 'add', new Set(), 0), /PPQ/)
  assert.throws(() => applySong(p, song, 'add', new Set(), 0xfffffff), /길이/)
  while (p.tracks.length < 15) p.tracks.push(makeTrack(p.tracks, 32))
  assert.throws(() => applySong(p, song, 'add', new Set(), 0), /채널/)
  song.tracks[0].notes[0].start = 10000 * 1920
  assert.throws(() => songText(song), /마디/)
})
