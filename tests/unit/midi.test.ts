import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseMidi, writeMidi as encode, type MidiEvent } from 'midi-file'
import { readMidi } from '@/core/midi/reader'
import { writeMidi } from '@/core/midi/writer'
import { tickToSeconds, secondsToTick } from '@/core/midi/tempo'
import type { Project } from '@/core/model'

function file(...tracks: MidiEvent[][]) {
  return new Uint8Array(
    encode({
      header: { format: tracks.length === 1 ? 0 : 1, numTracks: tracks.length, ticksPerBeat: 480 },
      tracks,
    }),
  )
}

const conductor: MidiEvent[] = [
  { deltaTime: 0, type: 'setTempo', microsecondsPerBeat: 500000 },
  { deltaTime: 0, type: 'timeSignature', numerator: 3, denominator: 4, metronome: 24, thirtyseconds: 8 },
  { deltaTime: 480, type: 'setTempo', microsecondsPerBeat: 1000000 },
  {
    deltaTime: 960,
    type: 'timeSignature',
    numerator: 6,
    denominator: 8,
    metronome: 36,
    thirtyseconds: 8,
  },
  { deltaTime: 480, type: 'endOfTrack' },
]
const music: MidiEvent[] = [
  { deltaTime: 0, type: 'trackName', text: 'Keys' },
  { deltaTime: 0, type: 'sysEx', data: [126, 127, 9, 1, 247] },
  { deltaTime: 0, type: 'programChange', channel: 2, programNumber: 4 },
  { deltaTime: 0, type: 'noteOn', channel: 2, noteNumber: 60, velocity: 90 },
  { deltaTime: 0, type: 'controller', channel: 2, controllerType: 64, value: 127 },
  { deltaTime: 120, type: 'noteOn', channel: 9, noteNumber: 60, velocity: 37 },
  { deltaTime: 60, type: 'noteOff', channel: 9, noteNumber: 60, velocity: 8 },
  { deltaTime: 0, type: 'pitchBend', channel: 2, value: -56 },
  { deltaTime: 300, type: 'noteOff', channel: 2, noteNumber: 60, velocity: 29 },
  { deltaTime: 0, type: 'controller', channel: 2, controllerType: 64, value: 0 },
  { deltaTime: 0, type: 'programChange', channel: 2, programNumber: 5 },
  { deltaTime: 0, type: 'marker', text: 'outro' },
  { deltaTime: 480, type: 'endOfTrack' },
]

test('a new multi-track project round trips with UTF-8, voices and adjacent notes', () => {
  const p: Project = {
    name: 'demo',
    bpm: 110,
    numerator: 4,
    denominator: 4,
    ppq: 960,
    tracks: ['피아노', 'Bass'].map((name, i) => ({
      id: String(i),
      color: '',
      muted: false,
      solo: false,
      channel: i,
      name,
      program: i * 33,
      notes: [0, 480].map((start) => ({
        id: String(start),
        start,
        pitch: 66,
        duration: 480,
        velocity: 99,
      })),
    })),
  }
  const imported = readMidi(writeMidi(p), 'demo.MIDI')
  assert.equal(imported.name, 'demo')
  assert.equal(imported.bpm, 110)
  assert.equal(imported.ppq, 960)
  assert.equal(imported.tracks[0].name, '피아노')
  assert.equal(imported.tracks[1].program, 33)
  assert.deepEqual(
    imported.tracks[0].notes.map((n) => [n.start, n.duration]),
    [
      [0, 480],
      [480, 480],
    ],
  )
  assert.equal(tickToSeconds(p, 1760), 1)
  assert.equal(secondsToTick(p, 1), 1760)
})

test('format 0 separates overlapping channels and retains release velocities', () => {
  const p = readMidi(file(music), 'keys.mid')
  assert.equal(p.tracks[0].channel, 2)
  assert.equal(p.tracks[0].program, 4)
  assert.deepEqual(
    p.tracks[0].notes.map((n) => [n.channel, n.duration, n.releaseVelocity]),
    [
      [2, 480, 29],
      [9, 60, 8],
    ],
  )
  assert.equal(parseMidi(writeMidi(p)).header.format, 0)
  assert.deepEqual(parseMidi(writeMidi(p)), parseMidi(file(music)))
})

test('editing a pitch after JSON recovery leaves source metadata, CC and event order intact', () => {
  const bytes = file(conductor, music)
  const p = readMidi(bytes, 'source.mid')
  assert.equal(p.tracks.length, 1)
  assert.equal(p.numerator, 3)
  p.tracks[0].notes[0].pitch = 65
  const before = JSON.stringify(p)
  const edited = parseMidi(writeMidi(JSON.parse(before)))
  const expected = parseMidi(bytes)
  for (const event of expected.tracks[1]) {
    if ((event.type === 'noteOn' || event.type === 'noteOff') && event.channel === 2)
      event.noteNumber = 65
  }
  assert.deepEqual(edited, expected)
  assert.equal(JSON.stringify(p), before)
})

test('tempo map is invertible and initial tempo, meter, and instrument edits keep later events', () => {
  const p = readMidi(file(conductor, music), 'source.mid')
  assert.equal(tickToSeconds(p, 480), 0.5)
  assert.equal(tickToSeconds(p, 960), 1.5)
  assert.equal(secondsToTick(p, 1), 720)
  p.bpm = 240
  p.numerator = 2
  p.tracks[0].program = 88
  assert.equal(tickToSeconds(p, 960), 1.25)
  const [meta, notes] = parseMidi(writeMidi(p)).tracks
  assert.deepEqual(
    meta.filter((e) => e.type === 'setTempo').map((e) => e.microsecondsPerBeat),
    [250000, 1000000],
  )
  assert.deepEqual(
    meta.filter((e) => e.type === 'timeSignature').map((e) => e.numerator),
    [2, 6],
  )
  assert.deepEqual(
    notes.filter((e) => e.type === 'programChange').map((e) => e.programNumber),
    [88, 5],
  )
})

test('invalid or unsupported data is rejected', () => {
  assert.throws(() => readMidi(new Uint8Array(8), 'x.mid'), /Invalid/)
  const bytes = file(music)
  assert.throws(() => readMidi(bytes.subarray(0, -4), 'truncated.mid'), /Invalid/)
  bytes[9] = 2
  assert.throws(() => readMidi(bytes, 'x.mid'), /formats/)
  bytes[9] = 0
  bytes[12] = 0xe8
  assert.throws(() => readMidi(bytes, 'x.mid'), /SMPTE/)
})

test('block encoding retains deltas, pitches and track boundaries in large files', () => {
  const p = readMidi(file(conductor, music), 'long.mid')
  const notes = Array.from({ length: 10000 }, (_, i) => ({
    id: String(i),
    pitch: 60 + (i % 12),
    start: 480 * i,
    duration: 240,
    velocity: 90,
  }))
  p.tracks[0].notes = notes
  const imported = readMidi(writeMidi(p), 'long.mid')
  assert.deepEqual(imported.source?.tracks[0], p.source?.tracks[0])
  assert.equal(imported.tracks[0].notes.length, notes.length)
  imported.tracks[0].notes.forEach((n, i) => {
    assert.equal(n.start, notes[i].start)
    assert.equal(n.pitch, notes[i].pitch)
    assert.equal(n.duration, notes[i].duration)
  })
})
