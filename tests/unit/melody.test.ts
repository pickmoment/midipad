import assert from 'node:assert/strict'
import test from 'node:test'
import { detectMelody } from '@/core/transcription/melody'

function phrase(rate: number, parts: [midi: number, seconds: number, level?: number][]) {
  const samples = new Float32Array(Math.round(parts.reduce((sum, [, s]) => sum + s, 0) * rate))
  let offset = 0
  for (const [midi, seconds, level = 0.2] of parts) {
    const step = (2 * Math.PI * 440 * 2 ** ((midi - 69) / 12)) / rate
    for (let i = 0; i < Math.round(seconds * rate); i++) {
      samples[offset++] = midi ? level * Math.sin(i * step) : 0
    }
  }
  return samples
}

test('melody preserves rests, dynamics, repeated keys and changes without a pause', () => {
  for (const rate of [22050, 44100, 48000]) {
    const samples = phrase(rate, [
      [0, 0.2],
      [45, 0.4, 0.1],
      [60, 0.4, 0.5],
      [0, 0.1],
      [60, 0.3],
      [61, 0.4],
      [81, 0.3],
    ])
    const progress: number[] = []
    const notes = detectMelody(samples, rate, 0.5, 100, (value) => progress.push(value))
    assert.deepEqual(
      notes.map((n) => n.midi),
      [45, 60, 60, 61, 81],
    )
    assert.ok(notes[0].velocity < notes[1].velocity)
    for (const [i, note] of notes.entries()) {
      assert.ok(Math.abs(note.start - [0.2, 0.6, 1.1, 1.4, 1.8][i]) <= 0.025)
      assert.ok(Math.abs(note.duration - [0.4, 0.4, 0.3, 0.4, 0.3][i]) <= 0.035)
      assert.ok(note.velocity > 0 && note.velocity <= 127)
      if (i) assert.ok(note.start >= notes[i - 1].start + notes[i - 1].duration - 1e-9)
    }
    assert.equal(progress[0], 0)
    assert.equal(progress.at(-1), 1)
    assert.deepEqual(
      progress,
      progress.toSorted((a, b) => a - b),
    )
  }
})

test('a humming voice with harmonics and vibrato stays on one key', () => {
  const rate = 22050
  let phase = 0
  const samples = Float32Array.from({ length: rate }, (_, i) => {
    const vibrato = 0.6 * Math.sin((2 * Math.PI * 5 * i) / rate)
    phase += (2 * Math.PI * 220 * 2 ** (vibrato / 12)) / rate
    return 0.25 * Math.sin(phase) + 0.35 * Math.sin(phase * 2) + 0.1 * Math.sin(phase * 3)
  })
  const notes = detectMelody(samples, rate, 0.5, 100)
  assert.deepEqual(
    notes.map((n) => n.midi),
    [57],
  )
  assert.equal(notes[0].duration, 1)
})

test('sensitivity and minimum duration filter quiet and transient tones independently', () => {
  const samples = phrase(22050, [
    [69, 0.5, 0.002],
    [0, 0.1],
    [72, 0.08],
    [0, 0.1],
    [76, 0.3],
  ])
  const keys = (s: number, ms: number) => detectMelody(samples, 22050, s, ms).map((n) => n.midi)
  assert.deepEqual(keys(0.2, 120), [76])
  assert.deepEqual(keys(0.9, 120), [69, 76])
  assert.deepEqual(keys(0.9, 50), [69, 72, 76])
})

test('empty, short, silent, DC and unpitched signals have no melody', () => {
  let seed = 1
  const noise = Float32Array.from({ length: 22050 }, () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647 - 0.5
  })
  for (const input of [
    new Float32Array(),
    phrase(22050, [[69, 0.02]]),
    new Float32Array(22050),
    new Float32Array(22050).fill(0.5),
    noise,
  ]) {
    assert.deepEqual(detectMelody(input, 22050, 1, 50), [])
  }
})
