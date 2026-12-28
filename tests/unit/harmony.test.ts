import assert from 'node:assert/strict'
import test from 'node:test'
import { demo } from '@/core/demo'
import { chordPitches } from '@/core/music/chords'
import { nextChords, suggestProgression, voiceProgression, type Flavor } from '@/core/music/harmony'
import { makeNote } from '@/core/music/note'
import { mod12 } from '@/core/music/scales'

const flavors: Flavor[] = ['pop', 'ballad', 'jazz', 'lofi', 'bossa', 'house', 'citypop', 'cinematic']
const classes = (pitches: number[]) => pitches.map(mod12).sort((a, b) => a - b)
const includes = (symbol: string, pitch: number) => classes(chordPitches(symbol)).includes(mod12(pitch))

test('extended chords keep their upper tones and accept alterations and slash bass', () => {
  assert.deepEqual(chordPitches('Dm11'), [62, 65, 69, 72, 76, 79])
  assert.deepEqual(chordPitches('G13'), [67, 71, 74, 77, 81, 88])
  assert.deepEqual(chordPitches('G7♭9/B'), [59, 67, 74, 77, 80])
  assert.deepEqual(chordPitches('Cmaj7#11'), [60, 64, 67, 71, 78])
  assert.deepEqual(chordPitches('A7sus4'), [69, 74, 76, 79])
  assert.throws(() => chordPitches('C14'))
})

test('all styles transpose the entire progression including slash bass and borrowed chords', () => {
  for (const mode of ['major', 'minor'] as const) {
    const patterns = new Set<string>()
    for (const flavor of flavors) {
      const base = suggestProgression(0, mode, flavor, 16, 0)
      patterns.add(base.slice(0, 4).join(' '))
      for (let root = 1; root < 12; root++) {
        const progression = suggestProgression(root, mode, flavor, 16, 0)
        progression.forEach((symbol, bar) => {
          const expected = chordPitches(base[bar]).map((p) => mod12(p + root))
          assert.deepEqual(chordPitches(symbol).map(mod12), expected)
        })
      }
    }
    assert.equal(patterns.size, flavors.length)
  }
  assert.deepEqual(suggestProgression(9, 'minor', 'pop', 4, 0), ['Am', 'F', 'C', 'G'])
  assert.equal(suggestProgression(0, 'major', 'pop', 0, 0).length, 1)
  assert.equal(suggestProgression(0, 'major', 'pop', 100, 0).length, 64)
})

test('demo melody receives distinct reproducible pop arrangements without editing the source', () => {
  const notes = demo().tracks[0].notes
  const snapshot = structuredClone(notes)
  const generate = (variant: number) => suggestProgression(0, 'major', 'pop', 4, variant, notes)
  assert.deepEqual(generate(0), generate(0))
  assert.equal(new Set([0, 1, 2, 3].map((v) => generate(v).join(' '))).size, 4)
  assert.deepEqual(notes, snapshot)
})

test('absolute timing counts held notes across bars and excludes notes outside the window', () => {
  const start = 5760
  const ticks = 1440
  const notes = [
    makeNote(67, 0, start, 127),
    makeNote(65, start - 240, ticks * 2 + 240, 90),
    makeNote(67, start + 3 * ticks, ticks, 127),
  ]
  const chords = suggestProgression(0, 'major', 'pop', 3, 0, notes, start, ticks)
  assert.ok(includes(chords[0], 65) && includes(chords[1], 65))
  assert.equal(chords[2], 'Am')
  const shifted = notes.map((note) => ({ ...note, start: note.start + 123 }))
  assert.deepEqual(suggestProgression(0, 'major', 'pop', 3, 0, shifted, start + 123, ticks), chords)
})

test('strong beats outweigh equally long weak notes and sustained chromatic notes can be harmonized', () => {
  const harmonize = (first: number, last: number) =>
    suggestProgression(0, 'major', 'pop', 1, 0, [
      makeNote(first, 0, 480, 90),
      makeNote(last, 1440, 480, 90),
    ])[0]
  assert.ok(includes(harmonize(69, 71), 69))
  assert.ok(includes(harmonize(71, 69), 71))
  assert.notEqual(harmonize(69, 71), harmonize(71, 69))
  for (let pitch = 60; pitch < 72; pitch++) {
    const [chord] = suggestProgression(0, 'major', 'pop', 1, 0, [makeNote(pitch, 0, 1920, 100)])
    assert.ok(includes(chord, pitch), chord)
  }
})

test('next chords offer tonic and secondary resolutions in major and minor', () => {
  assert.equal(nextChords([], 9, 'minor')[0], 'Am')
  assert.equal(nextChords(['Dm7', 'G7/B'], 0, 'major')[0], 'C')
  assert.equal(nextChords(['E7b9'], 9, 'minor')[0], 'Am')
  assert.equal(nextChords(['C', 'A7'], 0, 'major')[0], 'Dm')
  assert.equal(nextChords(['Gm7'], 5, 'major')[0], 'C')
  assert.equal(new Set(nextChords(['Bb7'], 0, 'major')).size, 3)
})

test('smooth voicings reduce leaps without losing tones or changing a prescribed bass', () => {
  const symbols = ['C', 'G', 'Am', 'F']
  const basic = voiceProgression(symbols, false)
  assert.deepEqual(
    basic,
    symbols.map((s) => chordPitches(s, 3)),
  )
  const travel = (rows: number[][]) =>
    rows
      .slice(1)
      .reduce(
        (sum, row, i) => sum + row.reduce((distance, p, j) => distance + Math.abs(p - rows[i][j]), 0),
        0,
      )
  assert.ok(travel(voiceProgression(symbols, true)) < travel(basic))
  assert.deepEqual(voiceProgression([], true), [])
  const extended = ['C/E', 'F/G', 'G7/F', 'Cmaj9', 'Dm11', 'G13', 'C69']
  const smooth = voiceProgression(extended, true)
  smooth.forEach((notes, i) => {
    const original = chordPitches(extended[i])
    assert.deepEqual(classes(notes), classes(original))
    assert.ok(notes.every((p, j) => p >= 47 && p <= 77 && (!j || p > notes[j - 1])))
    if (extended[i].includes('/')) assert.equal(mod12(notes[0]), mod12(original[0]))
  })
})
