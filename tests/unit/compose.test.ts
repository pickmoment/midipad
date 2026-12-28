import assert from 'node:assert/strict'
import test from 'node:test'
import { arpeggiate, drumPattern, drumPresets } from '@/core/music/patterns'
import { scaleChords, scalePitches, snapPitch } from '@/core/music/scales'
import { chordPitches } from '@/core/music/chords'
import { parsePhrase, parseText } from '@/core/music/parser'

test('simultaneous pitches share the onset and inherit group length and velocity independently', () => {
  const notes = parseText('[C4:2 E4@72 G4:8]:4@90 A4:8@127 [도미솔]:4.', 480, 120, 240)
  assert.deepEqual(
    notes.map((n) => [n.pitch, n.start, n.duration, n.velocity]),
    [
      [60, 240, 960, 90],
      [64, 240, 480, 72],
      [67, 240, 240, 90],
      [69, 1200, 240, 127],
      [60, 1440, 720, 96],
      [64, 1440, 720, 96],
      [67, 1440, 720, 96],
    ],
  )
  assert.deepEqual(
    parseText('[도:4 미:8 솔:4] -', 480, 120).map((n) => n.duration),
    [600, 240, 600],
  )
  assert.deepEqual(
    parseText('C4 D4 [E4 G4] A4', 480, 120).map((n) => n.start),
    [0, 120, 240, 240, 360],
  )
})

test('repetitions preserve internal and trailing rests, velocity, and independent note IDs', () => {
  const { notes, end } = parsePhrase('([도미솔]:8@100 R:8 솔:4@75)*2 쉼:4.', 480, 120)
  assert.deepEqual(
    notes.map((n) => n.start),
    [0, 0, 0, 480, 960, 960, 960, 1440],
  )
  assert.deepEqual(
    notes.map((n) => n.velocity),
    [100, 100, 100, 75, 100, 100, 100, 75],
  )
  assert.equal(end, 2640)
  assert.equal(new Set(notes.map((n) => n.id)).size, notes.length)
  assert.deepEqual(
    parseText('((C4:8)*2 R:8)*2', 101, 120).map((n) => n.start),
    [0, 51, 152, 202],
  )
  assert.deepEqual(
    parseText('(C4 D4 E4)*3', 480, 120).map((n) => n.pitch),
    [60, 62, 64, 60, 62, 64, 60, 62, 64],
  )
})

test('bar-based chord progressions repeat at the project meter', () => {
  const notes = parseText('(Cmaj7@88 | G7@56)*2', 480, 120, 0, 96, 1440)
  assert.equal(notes.length, 16)
  notes.forEach((n, i) => {
    assert.equal(n.start, Math.floor(i / 4) * 1440)
    assert.equal(n.velocity, i % 8 < 4 ? 88 : 56)
    assert.equal(n.duration, 1440)
  })
})

test('invalid simultaneity, strength and unbounded repetition are rejected', () => {
  for (const text of [
    '[도 미',
    '[]',
    '[C4 R]',
    '[C4 C4]',
    '[도미]x',
    '[C4 [D4]]',
    'C4@0',
    'A4@128',
    '도@',
    'R@20 C4',
    'C4:4@2@8',
    '(C4)*0',
    '(C4)*1.5',
    '(C4)*129',
    '((C4)*128)*128',
    '(도레미',
    'C4)*2',
    '()*2',
  ]) {
    assert.throws(() => parseText(text, 480, 120), text)
  }
})

test('parse English and Korean pitches, rests, ties, accidentals, explicit and dotted lengths', () => {
  const notes = parseText('C4:8 D♭4:4. R 도레미 - 파#4', 480, 120, 240, 84)
  assert.deepEqual(
    notes.map((n) => [n.pitch, n.start, n.duration]),
    [
      [60, 240, 240],
      [61, 480, 720],
      [60, 1320, 120],
      [62, 1440, 120],
      [64, 1560, 240],
      [66, 1800, 120],
    ],
  )
  assert.ok(notes.every((n) => n.velocity === 84))
  assert.equal(new Set(notes.map((n) => n.id)).size, notes.length)
  assert.deepEqual(
    parseText('C-1 A♭3 C5 G7 G9', 480, 120).map((n) => n.pitch),
    [0, 56, 72, 103, 127],
  )
  assert.equal(parseText('C5', 480, 120)[0].pitch, 72)
})

test('chord progressions fill a measure per chord using the project meter', () => {
  const notes = parseText('| Cmaj7 | Am7 | Dm7 | G7 |', 480, 120, 0, 100, 1440)
  assert.equal(notes.length, 16)
  assert.deepEqual(
    notes.map((n) => n.pitch),
    [60, 64, 67, 71, 69, 72, 76, 79, 62, 65, 69, 72, 67, 71, 74, 77],
  )
  notes.forEach((n, i) => {
    assert.equal(n.start, Math.floor(i / 4) * 1440)
    assert.equal(n.duration, 1440)
  })
  assert.deepEqual(
    parseText('도 레 | 미 파', 480, 120).map((n) => n.start),
    [0, 120, 1920, 2040],
  )
  assert.equal(parseText('C7 | F7 | G7', 480, 120).length, 12)
  assert.deepEqual(
    parseText('C4:8 C4:8 C4:8 C4:8', 101, 120).map((n) => n.duration),
    [51, 50, 51, 50],
  )
})

test('invalid notes or durations are rejected instead of silently truncating', () => {
  for (const text of ['', '  | |', 'r -', 'C4 H3', 'A9', 'C4:0', 'C4:3', 'C4:8:4', 'A12']) {
    assert.throws(() => parseText(text, 480, 120), text)
  }
})

test('chord inversions and slash bass', () => {
  assert.deepEqual(chordPitches('C', 4, 1), [64, 67, 72])
  assert.deepEqual(chordPitches('Dm', 4, -1), [57, 62, 65])
  assert.deepEqual(chordPitches('C/E'), [52, 60, 67])
  assert.deepEqual(chordPitches('F♯m7'), [66, 69, 73, 76])
  assert.throws(() => chordPitches('Cm', 9, 2))
})

test('scale helpers keep every note in scale and within the MIDI range', () => {
  assert.deepEqual(scaleChords(0, 'major'), ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'])
  assert.deepEqual(scaleChords(9, 'minor'), ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G'])
  for (const mode of ['major', 'minor'] as const) {
    for (let root = 0; root < 12; root++) {
      const scale = scalePitches(root, mode)
      for (const symbol of scaleChords(root, mode)) {
        assert.ok(chordPitches(symbol).every((n) => scale.includes(n % 12)))
      }
      for (let i = 0; i < 128; i++) {
        const pitch = snapPitch(i, root, mode)
        assert.ok(pitch >= 0 && pitch <= 127 && scale.includes(pitch % 12))
      }
    }
  }
})

test('each drum preset produces distinct quantized hits in the target bar', () => {
  const patterns = drumPresets.map((name) => drumPattern(name, 480, 120, 1440))
  for (const notes of patterns) {
    assert.equal(notes[0].pitch, 36)
    assert.equal(notes[0].start, 120)
    assert.ok(notes.every((n) => (n.start - 120) % 90 === 0 && n.start + n.duration <= 1560))
  }
  assert.equal(
    new Set(patterns.map((notes) => notes.map((n) => [n.start, n.pitch]).join())).size,
    patterns.length,
  )
})

test('arpeggiator restarts on chord changes, keeps channel metadata, trims the final step', () => {
  const chords = parseText('C | Dm', 480, 120).map((n) => ({ ...n, channel: 2 }))
  const snapshot = structuredClone(chords)
  const result = arpeggiate(chords, 400, 'updown')
  assert.deepEqual(
    result.map((n) => n.pitch),
    [60, 64, 67, 64, 60, 62, 65, 69, 65, 62],
  )
  assert.equal(result[4].duration, 320)
  assert.equal(result[5].start, 1920)
  assert.ok(result.every((n) => n.channel === 2))
  assert.deepEqual(chords, snapshot)
  assert.equal(arpeggiate(chords, 120, 'down')[0].pitch, 67)
  assert.throws(() => arpeggiate(chords, 0))
})
