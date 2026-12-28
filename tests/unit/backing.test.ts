import assert from 'node:assert/strict'
import test from 'node:test'
import { makeBacking, type Part } from '@/core/music/backing'
import { chordPitches } from '@/core/music/chords'
import type { Flavor } from '@/core/music/harmony'

const styles: Flavor[] = ['pop', 'ballad', 'jazz', 'lofi', 'house', 'bossa', 'cinematic', 'citypop']
const parts: Part[] = ['guitar', 'drums', 'bass', 'keys', 'strings']
const symbols = ['C/E', 'Am7', 'B♭maj7', 'G7']
const options: Parameters<typeof makeBacking>[0] = {
  flavor: 'pop',
  symbols,
  voicings: symbols.map((symbol) => chordPitches(symbol)),
  parts,
  start: 125,
  barTicks: 1920,
  numerator: 4,
  denominator: 4,
  density: 60,
  swing: 0,
  variation: 0,
}

test('each part has eight distinct grooves with valid GM notes and independent IDs', () => {
  const ids = new Set<string>()
  const grooves = styles.map((flavor) => {
    const tracks = makeBacking({ ...options, flavor, density: 100 })
    assert.deepEqual(
      tracks.map((t) => t.part),
      parts,
    )
    return tracks.map(({ program, notes }) => {
      assert.ok(program >= 0 && program <= 127)
      assert.ok(notes.length > 0)
      let previous = options.start
      return notes
        .map(({ id, start, pitch, duration, velocity }) => {
          assert.ok(!ids.has(id))
          ids.add(id)
          assert.ok(start >= previous)
          assert.ok([start, pitch, duration, velocity].every(Number.isInteger))
          assert.ok(velocity > 0 && velocity <= 127 && pitch >= 0 && pitch <= 127 && duration > 0)
          previous = start
          return [start, pitch]
        })
        .join()
    })
  })
  parts.forEach((part, i) => assert.equal(new Set(grooves.map((g) => g[i])).size, styles.length, part))
})

test('bass follows slash symbols independently of the keyboard inversion, guitar strums are staggered', () => {
  const voicings = [[55, 60, 64]]
  const [bass, keys, guitar] = makeBacking({
    ...options,
    symbols: ['C/E'],
    voicings,
    parts: ['bass', 'keys', 'guitar'],
  })
  assert.equal(bass.notes[0].pitch, 40)
  assert.deepEqual(
    keys.notes.slice(0, 3).map((n) => n.pitch),
    voicings[0],
  )
  assert.deepEqual(
    guitar.notes.slice(0, 3).map((n) => n.start),
    [125, 137, 149],
  )
  assert.deepEqual(voicings, [[55, 60, 64]])
})

test('house kicks stay on beats while swing delays offbeat hats from straight to triplet time', () => {
  function hits(pitch: number, swing: number) {
    const [drums] = makeBacking({ ...options, flavor: 'house', parts: ['drums'], density: 0, swing })
    return drums.notes
      .filter((n) => n.pitch === pitch)
      .slice(0, 4)
      .map((n) => n.start - options.start)
  }
  assert.deepEqual(hits(36, 0), [0, 480, 960, 1440])
  assert.deepEqual(hits(36, 100), hits(36, 0))
  assert.deepEqual(hits(46, 0), [240, 720, 1200, 1680])
  assert.deepEqual(hits(46, 100), [320, 800, 1280, 1760])
})

test('3/4 and 6/8 have different pulses, with no rounding drift at fractional bar lengths', () => {
  function beats(numerator: number, denominator: number) {
    const [bass] = makeBacking({
      ...options,
      flavor: 'jazz',
      barTicks: 1440,
      parts: ['bass'],
      numerator,
      denominator,
      density: 0,
    })
    return bass.notes.map((n) => n.start - options.start).filter((n) => n < 1440)
  }
  assert.deepEqual(beats(3, 4), [0, 480, 960])
  assert.deepEqual(beats(6, 8), [0, 720])
  const barTicks = 353.5
  for (const flavor of styles) {
    const tracks = makeBacking({
      ...options,
      flavor,
      barTicks,
      numerator: 7,
      denominator: 8,
      swing: 100,
    })
    for (const { notes } of tracks) {
      for (let i = 0; i < symbols.length; i++) {
        const start = Math.round(options.start + i * barTicks)
        const end = Math.round(options.start + (i + 1) * barTicks)
        const bar = notes.filter((n) => n.start >= start && n.start < end)
        assert.ok(bar.length && bar.every((n) => n.start + n.duration <= end))
      }
    }
  }
})

test('variation repeats the performance, density adds ornaments and the fourth bar has a fill', () => {
  const render = (density: number, variation: number) =>
    makeBacking({ ...options, density, variation }).map(({ notes }) =>
      notes.map((n) => [n.start, n.pitch, n.duration, n.velocity]),
    )
  assert.deepEqual(render(50, 7), render(50, 7))
  assert.notDeepEqual(render(50, 7), render(50, 8))
  const sparse = render(0, 0)
  render(100, 0).forEach((notes, i) => assert.ok(notes.length > sparse[i].length))
  const toms = sparse[parts.indexOf('drums')].filter(([, pitch]) => pitch === 41 || pitch === 45)
  assert.ok(toms.length && toms.every(([tick]) => tick >= options.start + 3 * options.barTicks))
})

test('single-bar variations change each part’s rhythm at the default density', () => {
  for (const flavor of styles) {
    const onsets = (variation: number) =>
      makeBacking({
        ...options,
        flavor,
        variation,
        symbols: ['C'],
        voicings: [[60, 64, 67]],
      }).map((track) => track.notes.map((note) => note.start))
    const initial = onsets(0)
    onsets(1).forEach((notes, i) => assert.notDeepEqual(notes, initial[i], flavor + ' ' + parts[i]))
  }
})

test('sparse one-, two-, and three-beat bars keep all selected parts audible', () => {
  for (const numerator of [1, 2, 3]) {
    for (const flavor of styles) {
      const barTicks = numerator * 480
      const tracks = makeBacking({ ...options, flavor, numerator, barTicks, density: 0 })
      for (const { notes, part } of tracks) {
        const bars = new Set(notes.map((note) => Math.floor((note.start - options.start) / barTicks)))
        assert.deepEqual([...bars], [0, 1, 2, 3], flavor + ' ' + part)
      }
    }
  }
})
