import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseMidi, writeMidi as encode, type MidiEvent } from 'midi-file'
import { editNotes, mergeTracks, splitChannels } from '@/core/editor/edits'
import { readMidi } from '@/core/midi/reader'
import { writeMidi } from '@/core/midi/writer'

import type { Note } from '@/core/model'

const note = (start: number, pitch: number, duration: number, channel = 0): Note => ({
  id: [start, pitch, channel].join('/'),
  pitch,
  start,
  duration,
  channel,
  velocity: 88,
})

test('legato treats chords as one onset, overlap only trims the same voice and dedupe respects channel', () => {
  const notes = [note(20, 60, 40), note(20, 67, 110), note(60, 67, 40, 9), note(100, 67, 10)]
  assert.deepEqual(
    editNotes(notes, 'legato', 10).map((n) => n.duration),
    [80, 80, 40, 10],
  )
  assert.deepEqual(
    editNotes(notes, 'overlap', 10).map((n) => n.duration),
    [40, 80, 40, 10],
  )
  const other = note(20, 60, 40, 1)
  assert.deepEqual(editNotes([...notes, notes[0], other], 'dedupe', 10), [...notes, other])
  assert.equal(notes[1].duration, 110)
})

test('reverse mirrors full spans; stretch scales from first onset without gaps', () => {
  const notes = [note(10, 60, 7), note(17, 62, 7)]
  const reverse = editNotes(notes, 'reverse', 5)
  assert.deepEqual(
    reverse.map((n) => n.start),
    [17, 10],
  )
  assert.deepEqual(editNotes(reverse, 'reverse', 5), notes)
  const scaled = editNotes(notes, 'stretch', 5, 0.5)
  assert.deepEqual(
    scaled.map((n) => [n.start, n.duration]),
    [
      [10, 4],
      [14, 3],
    ],
  )
})

test('repeat keeps originals and generates unique IDs without inheriting event order', () => {
  const notes = [note(20, 60, 10), note(50, 62, 10)]
  notes[0].sourceOrder = [0, 1]
  const repeated = editNotes(notes, 'repeat', 10, 2)
  assert.deepEqual(
    repeated.map((n) => n.start),
    [20, 50, 60, 90, 100, 130],
  )
  assert.equal(new Set(repeated.map((n) => n.id)).size, repeated.length)
  assert.equal(repeated[2].sourceOrder, undefined)
})

test('pitch, velocity and timing stay in bounds', () => {
  const notes = [note(0, 0, 20), note(58, 122, 20)]
  assert.deepEqual(
    editNotes(notes, 'quantize', 30).map((n) => n.start),
    [0, 60],
  )
  assert.equal(editNotes(notes, 'transpose', 30, 10)[1].pitch, 127)
  assert.equal(editNotes(notes, 'transpose', 30, -1)[0].pitch, 0)
  assert.equal(editNotes(notes, 'length', 30, 0)[0].duration, 1)
  assert.equal(editNotes(notes, 'velocity', 30, 200)[0].velocity, 127)
  for (const n of editNotes(notes, 'humanize', 30)) {
    assert.ok(n.start >= 0)
    assert.ok(n.velocity >= 80 && n.velocity <= 96)
  }
})

test('split format 0 by channel, preserving absolute controller times, tempo, and undo state', () => {
  const events: MidiEvent[] = [
    { deltaTime: 0, type: 'setTempo', microsecondsPerBeat: 500000 },
    { deltaTime: 0, type: 'programChange', channel: 1, programNumber: 81 },
    { deltaTime: 0, type: 'noteOn', channel: 0, noteNumber: 60, velocity: 98 },
    { deltaTime: 12, type: 'noteOn', channel: 1, noteNumber: 60, velocity: 64 },
    { deltaTime: 18, type: 'controller', channel: 1, controllerType: 7, value: 111 },
    { deltaTime: 6, type: 'noteOff', channel: 0, noteNumber: 60, velocity: 0 },
    { deltaTime: 12, type: 'noteOff', channel: 1, noteNumber: 60, velocity: 0 },
    { deltaTime: 12, type: 'endOfTrack' },
  ]
  const data = encode({ header: { format: 0, numTracks: 1, ticksPerBeat: 96 }, tracks: [events] })
  const p = readMidi(new Uint8Array(data), 'split.mid')
  const split = splitChannels(p, p.tracks[0])
  assert.equal(split.tracks.length, 2)
  assert.equal(split.tracks[1].program, 81)
  assert.equal(split.tracks[1].notes[0].start, 12)
  assert.equal(p.tracks[0].notes.length, 2)
  assert.equal(p.source?.tracks.length, 1)
  assert.equal(splitChannels(split, split.tracks[0]), split)
  const exported = parseMidi(writeMidi(split))
  assert.equal(exported.header.format, 1)
  assert.equal(exported.tracks[0].filter((e) => e.type === 'setTempo').length, 1)
  assert.equal(
    exported.tracks[0].some((e) => e.type === 'controller'),
    false,
  )
  let tick = 0
  const cc: number[] = []
  for (const e of exported.tracks[1]) {
    tick += e.deltaTime
    if (e.type === 'controller') cc.push(tick)
    if ('channel' in e) assert.equal(e.channel, 1)
  }
  assert.deepEqual(cc, [30])
  assert.equal(tick, 60)
  const merged = mergeTracks(split, split.tracks[0], split.tracks[1])
  const output = parseMidi(writeMidi(merged))
  assert.equal(output.tracks.length, 1)
  assert.equal(merged.tracks[0].notes.length, 2)
  assert.equal(
    output.tracks[0].find((e) => e.type === 'programChange' && e.channel === 1)?.type,
    'programChange',
  )
  tick = 0
  const mergedCC: number[] = []
  for (const e of output.tracks[0]) {
    tick += e.deltaTime
    if (e.type === 'controller') mergedCC.push(tick)
  }
  assert.deepEqual(mergedCC, [30])
  assert.equal(tick, 60)
  assert.equal(split.tracks.length, 2)
})

test('merging new tracks preserves channels and instruments; source indices shift after removal', () => {
  const tracks = [0, 1, 2].map((i) => ({
    id: String(i),
    channel: i,
    name: 'track' + i,
    program: 10 + i,
    muted: false,
    solo: false,
    color: '#123456',
    notes: [{ ...note(i * 60, 60 + i, 30), channel: undefined }],
  }))
  const p = { name: 'test', ppq: 480, bpm: 120, numerator: 4, denominator: 4, tracks }
  const merged = mergeTracks(p, tracks[0], tracks[1])
  assert.deepEqual(
    merged.tracks[0].notes.map((n) => n.channel),
    [0, 1],
  )
  const output = parseMidi(writeMidi(merged))
  assert.deepEqual(
    output.tracks[0].filter((e) => e.type === 'programChange').map((e) => e.programNumber),
    [10, 11],
  )
  const loaded = readMidi(writeMidi(p), 'file.mid')
  const again = mergeTracks(loaded, loaded.tracks[2], loaded.tracks[0])
  assert.deepEqual(
    again.tracks.map((t) => t.sourceIndex),
    [0, 1],
  )
  assert.deepEqual(parseMidi(writeMidi(again)).tracks[0], loaded.source?.tracks[1])
  assert.equal(loaded.source?.tracks.length, 3)
})
