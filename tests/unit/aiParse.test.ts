import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSong, songLimits } from '@/core/ai/parse'
import { blank } from '@/core/project'
import type { Project } from '@/core/model'

function snapshot(project: Project) {
  return project.tracks.map((t) => t.notes.map((n) => [n.pitch, n.start, n.duration, n.velocity]))
}

test('extracts a fenced multitrack score with metadata, accidentals, aliases and independent channels', () => {
  const text = [
    'Here is the music.',
    '```midipad',
    '@title 밤 산책',
    '@bpm 91.5',
    '@time 6/8',
    '@key B♭ Minor',
    '@track Grand Piano',
    '([C4 E4:8 G4]:4.@93 R:4. | (도:8 레:8)*3)*2',
    '@track Electric Bass',
    '(C2:2. | G2:2.)*2',
    '@track Drum Kit',
    '(C2:4 F#2:8 D2:4 R:8 | R:2.)*2',
    '@track GM 128',
    '(R:2. | F♯5:2.)*2',
    '```',
    'Enjoy!',
  ].join('\n')
  const { project, bars, key, warnings, corrected } = parseSong(text, blank())
  assert.deepEqual(key, { root: 10, mode: 'minor' })
  assert.deepEqual(
    [project.name, project.bpm, project.numerator, project.denominator],
    ['밤 산책', 91.5, 6, 8],
  )
  assert.deepEqual(
    project.tracks.map((t) => [t.program, t.channel, t.notes.length]),
    [
      [0, 0, 18],
      [33, 1, 4],
      [0, 9, 6],
      [127, 2, 2],
    ],
  )
  assert.deepEqual(snapshot(project)[0].slice(0, 4), [
    [60, 0, 720, 93],
    [64, 0, 240, 93],
    [67, 0, 720, 93],
    [60, 1440, 240, 96],
  ])
  assert.equal(bars, 4)
  assert.deepEqual(warnings, [])
  assert.equal(corrected, undefined)
})

test('short and missing bars insert explicit rests, preserving chord meaning and all note data', () => {
  const score = parseSong(
    '@key C Major\n@track Piano\n(C7:4 | G7:4)*2\n@track GM 1\nC4:8 -:8 | R:1 | [C4 E4]:4.',
    blank(),
  )
  assert.equal(score.bars, 4)
  assert.equal(score.project.tracks[0].notes.length, 16)
  assert.deepEqual(snapshot(score.project)[1], [
    [60, 0, 480, 96],
    [60, 3840, 720, 96],
    [64, 3840, 720, 96],
  ])
  assert.ok(score.warnings.some((w) => w.includes('GM 1') && w.includes('4마디')))
  assert.ok(score.corrected?.endsWith(' | R:1'))
  const fixed = parseSong(score.corrected!, blank())
  assert.deepEqual(fixed.warnings, [])
  assert.equal(fixed.bars, score.bars)
  assert.deepEqual(fixed.key, score.key)
  assert.deepEqual(snapshot(fixed.project), snapshot(score.project))
})

test('raw quick input uses default meter, tempo and timing without changing the editor project', () => {
  const defaults = { ...blank(), ppq: 101, numerator: 3, bpm: 94 }
  const before = structuredClone(defaults)
  const song = parseSong('도:8 레:8 미:2', defaults)
  assert.deepEqual(defaults, before)
  assert.equal(song.bars, 1)
  assert.equal(song.project.bpm, 94)
  assert.deepEqual(snapshot(song.project), [
    [
      [60, 0, 51, 96],
      [62, 51, 50, 96],
      [64, 101, 202, 96],
    ],
  ])
  assert.equal(song.warnings.length, 0)
  const dotted = parseSong('C4:128.', defaults)
  assert.equal(parseSong(dotted.corrected!, defaults).warnings.length, 0)
})

test('extracts prose-wrapped raw scores but reports invalid music at either edge', () => {
  const text = '요청하신 4마디 악보입니다.\n\n@title Hello\n@track Piano\nC4:1\n\n즐거운 연주 되세요!'
  assert.equal(parseSong(text, blank()).project.name, 'Hello')
  const english = "Here's a score.\n@track Piano\nC4:1\nHope this helps!"
  assert.equal(parseSong(english, blank()).bars, 1)
  assert.throws(() => parseSong(english + '\nH4:1', blank()))
  assert.throws(() => parseSong('C4:2 H4:2\n' + english, blank()))
  assert.throws(() => parseSong('@note C4 0 1/2 90', blank()))
})

test('padding one-bar tracks never changes implicit lengths, octave seven pitches or ties', () => {
  for (const phrase of [
    'C4',
    'G7',
    'C7 D7',
    '[E4 G4]',
    '[C4 E4:1]@70',
    'C4:4 -:8',
    'G7:4 | R:1',
    'C4:1 | | D4:1',
  ]) {
    const song = parseSong(
      '@track Piano\n' + phrase + '\n@track Flute\nC4:1 | -:1 | D4:1 | E4:1',
      blank(),
    )
    const fixed = parseSong(song.corrected!, blank())
    assert.deepEqual(fixed.warnings, [], phrase)
    assert.deepEqual(snapshot(fixed.project), snapshot(song.project), phrase)
  }
})

test('exact fraction tracks allow overlapping notes, infer length and do not require padding', () => {
  const song = parseSong(
    '@track Flute\n@note C4 1/480 17/32 90\n@note Db4 0 9/2 78\n@track Drum Kit\n@note C2 0 1/2 80',
    blank(),
  )
  assert.equal(song.bars, 2)
  assert.deepEqual(snapshot(song.project), [
    [
      [60, 1, 255, 90],
      [61, 0, 2160, 78],
    ],
    [[36, 0, 240, 80]],
  ])
  assert.equal(song.warnings.length, 0)
  assert.equal(song.corrected, undefined)
})

test('rejects errors with the track and offending bar including after repeated measures', () => {
  for (const bad of ['(C4:4)*5', '[C4 E4]:1 R:8', 'H4', '[C4', 'R:4@64', '도:3']) {
    assert.throws(
      () => parseSong('@track Piano\nC4:1\n@track Flute\n(C4:1 | R:1)*2 | ' + bad, blank()),
      /Flute · 5마디/,
      bad,
    )
  }
})

test('rejects invalid settings and malformed or mixed exact tracks', () => {
  for (const header of [
    '@time 0/4',
    '@time 3/5',
    '@bpm -5',
    '@key Q Major',
    '@track GM 129',
    '@track GM 0',
    '@track Unknown',
    '@title',
    '@foo test',
  ]) {
    assert.throws(() => parseSong(header + '\nC4:1', blank()), header)
  }
  for (const note of [
    'C4 0 0 90',
    'C4 -1 1 90',
    'C4 0 1/0 33',
    'F#4 0 1/4 128',
    'C4 0 1',
    'C4 0 1 90\nC4:4',
    'C4 90000000 1 90',
  ]) {
    assert.throws(() => parseSong('@track Piano\n@note ' + note, blank()), note)
  }
})

test('bounds score and repeat expansion before generating notes', () => {
  assert.throws(() => parseSong('@track Piano\nR:1 | R:1', blank()), /음표/)
  assert.throws(
    () => parseSong('C4:1 | ' + 'BAD'.repeat(50000), blank()),
    (e: Error) => e.message.length < 300,
  )
  assert.throws(() => parseSong('A'.repeat(songLimits.chars + 1), blank()))
  assert.throws(() => parseSong('@track Piano\nC4:1\n'.repeat(songLimits.tracks + 1), blank()))
  assert.throws(() => parseSong('(([도미솔]:4)*128)*128', blank()))
  assert.throws(() => parseSong('([' + 'C4 '.repeat(4000) + '])*128', blank()))
})
