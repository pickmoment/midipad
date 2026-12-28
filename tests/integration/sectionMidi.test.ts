import assert from 'node:assert/strict'
import test from 'node:test'
import { parseMidi, writeMidi as encode, type MidiEvent } from 'midi-file'
import { points } from '@/core/editor/events'
import { readMidi } from '@/core/midi/reader'
import { displayName } from '@/core/midi/shared'
import { tickToSeconds } from '@/core/midi/tempo'
import { writeMidi } from '@/core/midi/writer'
import { endTick } from '@/core/project'
import { checkedProject } from '@/core/projectFile'
import {
  deleteSectionTime,
  duplicateSection,
  extractSection,
  moveSection,
  replaceSections,
} from '@/core/sections'

const bar = 1920
function source() {
  const conductor: MidiEvent[] = [
    { type: 'setTempo', deltaTime: 0, microsecondsPerBeat: 500000 },
    { type: 'setTempo', deltaTime: bar / 2, microsecondsPerBeat: 1000000 },
    { type: 'marker', text: 'external cue', deltaTime: bar },
    { type: 'endOfTrack', deltaTime: bar / 2 },
  ]
  const keys: MidiEvent[] = [
    { type: 'trackName', text: 'Keys', deltaTime: 0 },
    { type: 'programChange', channel: 2, programNumber: 24, deltaTime: 0 },
    { type: 'noteOn', noteNumber: 55, velocity: 90, channel: 2, deltaTime: 0 },
    { type: 'controller', channel: 2, controllerType: 64, value: 127, deltaTime: bar / 2 },
    { type: 'noteOff', noteNumber: 55, velocity: 5, channel: 2, deltaTime: bar / 2 },
    { type: 'noteOn', noteNumber: 64, velocity: 82, channel: 2, deltaTime: 0 },
    { type: 'pitchBend', channel: 2, value: 1500, deltaTime: 60 },
    { type: 'noteOff', noteNumber: 64, velocity: 11, channel: 2, deltaTime: 180 },
    { type: 'controller', channel: 2, controllerType: 64, value: 0, deltaTime: 240 },
    { type: 'endOfTrack', deltaTime: bar - 480 },
  ]
  const bytes = new Uint8Array(
    encode({
      header: { format: 1, numTracks: 2, ticksPerBeat: 480 },
      tracks: [conductor, keys],
    }),
  )
  const imported = readMidi(bytes, 'Source.mid')
  assert.equal(imported.sections, undefined)
  assert.deepEqual(writeMidi(imported), bytes)
  return replaceSections(imported, [
    { id: 'a', name: '도입', start: 0, end: bar },
    { id: 'b', name: '후렴', start: bar, end: bar * 2 },
  ])
}

test('readable section markers round-trip through MIDI without adopting or duplicating external cues', () => {
  const p = { ...source(), minBars: 8 }
  const bytes = writeMidi(p)
  const markers = parseMidi(bytes)
    .tracks[0].filter((e) => e.type === 'marker')
    .map((e) => displayName(e.text))
  assert.equal(markers.length, 3)
  assert.match(markers[0], /^도입 /)
  assert.equal(markers[2], 'external cue')
  const saved = checkedProject(readMidi(bytes, 'titles.mid'))
  const ranges = (s: typeof p.sections) =>
    s?.map(({ name, color, start, end }) => [name, color, start, end])
  assert.deepEqual(ranges(saved.sections), ranges(p.sections))
  assert.equal(endTick(saved), 8 * bar)
  assert.deepEqual(writeMidi(saved), bytes)
  const clear = replaceSections(saved, [])
  assert.deepEqual(
    parseMidi(writeMidi(clear))
      .tracks[0].filter((e) => e.type === 'marker')
      .map((e) => e.text),
    ['external cue'],
  )
})

test('extract and ripple delete chase tempo and pedal state and retain release velocity', () => {
  const p = source()
  const snapshot = structuredClone(p)
  for (const next of [extractSection(p, 'b'), deleteSectionTime(p, 'a')]) {
    const saved = checkedProject(readMidi(writeMidi(next), 'cut.mid'))
    assert.equal(saved.bpm, 60)
    assert.equal(saved.tracks[0].program, 24)
    assert.equal(saved.tracks[0].notes[0].releaseVelocity, 11)
    assert.equal(saved.tracks[0].notes[0].start, 0)
    assert.deepEqual(
      points(saved, saved.tracks[0]).map((e) => [e.tick, e.value]),
      [
        [0, 127],
        [60, 1500],
        [480, 0],
      ],
    )
  }
  assert.deepEqual(p, snapshot)
})

test('movement and repetition retime MIDI automation and tempo with the notes', () => {
  const p = source()
  const moved = moveSection(p, 'b', 0)
  assert.equal(tickToSeconds(moved, bar), 4)
  assert.equal(tickToSeconds(moved, 2 * bar), 7)
  assert.deepEqual(
    moved.tracks[0].notes.map((n) => [n.pitch, n.start]),
    [
      [64, 0],
      [55, bar],
    ],
  )
  const doubled = duplicateSection(p, 'a')
  assert.equal(tickToSeconds(doubled, bar * 2), 6)
  assert.equal(tickToSeconds(doubled, bar * 3), 10)
  const saved = readMidi(writeMidi(doubled), 'repeat.mid')
  assert.deepEqual(
    saved.tracks[0].notes.map((n) => [n.start, n.duration]),
    [
      [0, bar],
      [bar, bar],
      [bar * 2, 240],
    ],
  )
  assert.deepEqual(
    points(saved, saved.tracks[0])
      .filter((e) => e.cc === 64)
      .map((e) => [e.tick, e.value]),
    [
      [bar / 2, 127],
      [bar, 0],
      [bar * 1.5, 127],
      [bar * 2 + 480, 0],
    ],
  )
  assert.equal(tickToSeconds(saved, bar * 3), 10)
})

test('a silent partial-bar MIDI excerpt retains imported lanes and exact ending', () => {
  const tracks = [0, 2].map((channel): MidiEvent[] => [
    { type: 'trackName', deltaTime: 0, text: 'Track ' + channel },
    { type: 'noteOn', deltaTime: 0, channel, noteNumber: 60, velocity: 90 },
    { type: 'noteOff', deltaTime: 120, channel, noteNumber: 60, velocity: 0 },
    { type: 'endOfTrack', deltaTime: bar - 120 },
  ])
  const imported = readMidi(
    new Uint8Array(
      encode({
        header: { format: 1, numTracks: 2, ticksPerBeat: 480 },
        tracks,
      }),
    ),
    'Silent.mid',
  )
  const p = replaceSections(imported, [{ id: 'gap', name: '쉼', start: bar / 2, end: bar }])
  const saved = readMidi(writeMidi(extractSection(p, 'gap')), 'Rest.mid')
  assert.deepEqual(
    saved.tracks.map((t) => [t.name, t.channel, t.notes.length]),
    [
      ['Track 0', 0, 0],
      ['Track 2', 2, 0],
    ],
  )
  for (const list of saved.source!.tracks)
    assert.equal(
      list.reduce((t, event) => t + event.deltaTime, 0),
      bar / 2,
    )
})
