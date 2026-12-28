import test from 'node:test'
import assert from 'node:assert/strict'
import { blank } from '@/core/project'
import { tickToSeconds } from '@/core/midi/tempo'
import { readMidi } from '@/core/midi/reader'
import { writeMidi } from '@/core/midi/writer'
import { transcribedTrack } from '@/core/transcription/track'
import { applySong } from '@/core/ai/transfer'

test('a recording at the cursor keeps its duration across a tempo change and MIDI export', () => {
  const project = blank()
  project.source = {
    header: { format: 1, ticksPerBeat: 480, numTracks: 1 },
    tracks: [[{ type: 'setTempo', deltaTime: 480, microsecondsPerBeat: 1000000 }]],
  }
  const detected = [{ midi: 69, start: 0.125, duration: 0.75, velocity: 96 }]
  const track = transcribedTrack(project, detected, '허밍', 73, 240, 0, true)
  assert.equal(track.notes[0].start, 240)
  assert.equal(track.notes[0].duration, 480)
  const untrimmed = transcribedTrack(project, detected, '허밍', 73, 240, 0, false)
  assert.equal(untrimmed.notes[0].start, 360)
  assert.equal(untrimmed.notes[0].duration, 420)
  const added = applySong(project, { ...project, tracks: [track] }, 'add', new Set(), 0)
  assert.equal(project.tracks.length, 1)
  assert.equal(added.project.tracks[1].channel, 1)
  assert.equal(added.selection.size, 1)
  const result = readMidi(writeMidi(added.project), 'voice.mid')
  const voice = result.tracks.find((t) => t.notes.length)!
  const n = voice.notes[0]
  assert.equal(voice.program, 73)
  assert.equal(n.pitch, 69)
  assert.equal(tickToSeconds(result, n.start + n.duration) - tickToSeconds(result, n.start), 0.75)
})

test('quantization preserves simultaneous keys and resolves repeated note-ons on one pitch', () => {
  const detected = [
    { midi: 64, start: 0.01, duration: 0.05, velocity: 70 },
    { midi: 60, start: 0, duration: 0.4, velocity: 60 },
    { midi: 60, start: 0.02, duration: 0.12, velocity: 90 },
    { midi: 60, start: 0.245, duration: 0.25, velocity: 85 },
  ]
  const track = transcribedTrack(blank(), detected, 'Chord', 0, 31, 16, true)
  assert.deepEqual(
    track.notes.map((n) => [n.pitch, n.start, n.duration, n.velocity]),
    [
      [60, 31, 240, 90],
      [64, 31, 120, 70],
      [60, 271, 240, 85],
    ],
  )
})
