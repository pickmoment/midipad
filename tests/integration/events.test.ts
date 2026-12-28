import assert from 'node:assert/strict'
import test from 'node:test'
import { blank } from '@/core/project'
import { readMidi } from '@/core/midi/reader'
import { writeMidi } from '@/core/midi/writer'
import { tickToSeconds } from '@/core/midi/tempo'
import { points, editPoint } from '@/core/editor/events'

test('event edits persist initial meter, tempo, subsequent changes, CC and bends', () => {
  const p = { ...blank(), bpm: 100, numerator: 3, denominator: 8 }
  let next = editPoint(p, p.tracks[0], { type: 'setTempo', tick: 480, value: 60 })
  next = editPoint(next, next.tracks[0], { type: 'controller', tick: 0, cc: 64, value: 127 })
  next = editPoint(next, next.tracks[0], { type: 'pitchBend', tick: 240, value: -3500 })
  const saved = readMidi(writeMidi(next), 'events.mid')
  assert.deepEqual([saved.bpm, saved.numerator, saved.denominator], [100, 3, 8])
  assert.deepEqual(
    points(saved, saved.tracks[0]).map((e) => [e.tick, e.value]),
    [
      [0, 127],
      [240, -3500],
      [480, 60],
    ],
  )
  assert.equal(tickToSeconds(saved, 960), 1.6)
  assert.equal(p.source, undefined)
})

test('adding, moving and removing events remaps note indices without moving notes', () => {
  const p = blank()
  p.tracks[0].notes.push({ id: '1', pitch: 60, velocity: 100, start: 100, duration: 400 })
  const original = readMidi(writeMidi(p), 'sequence.mid')
  const snapshot = structuredClone(original)
  const point = { type: 'controller' as const, cc: 7, tick: 50, value: 40 }
  const added = editPoint(original, original.tracks[0], point)
  const moved = editPoint(
    added,
    added.tracks[0],
    { ...point, tick: 240 },
    points(added, added.tracks[0])[0],
  )
  const removed = editPoint(moved, moved.tracks[0], undefined, points(moved, moved.tracks[0])[0])
  for (const v of [added, moved, removed]) {
    const [on, off] = v.tracks[0].notes[0].sourceOrder!
    const events = v.source!.tracks[0]
    assert.equal(events[on].type, 'noteOn')
    assert.equal(events[off].type, 'noteOff')
    assert.equal(
      events.slice(0, on + 1).reduce((s, e) => s + e.deltaTime, 0),
      100,
    )
    assert.equal(
      events.slice(0, off + 1).reduce((s, e) => s + e.deltaTime, 0),
      500,
    )
  }
  assert.deepEqual(original, snapshot)
  assert.deepEqual(writeMidi(removed), writeMidi(original))
})
