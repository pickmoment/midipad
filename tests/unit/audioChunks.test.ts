import assert from 'node:assert/strict'
import test from 'node:test'
import { appendBlock, audioBlock, blockSize } from '@/core/transcription/chunks'
import { detectMelody } from '@/core/transcription/melody'
import { sampleRate, type DetectedNote } from '@/core/transcription/types'

test('chunked analysis keeps a sustained key across two cuts and preserves the last release', () => {
  const input = new Float32Array(2 * blockSize + sampleRate)
  for (let i = blockSize - sampleRate; i < input.length; i++) {
    input[i] = 0.2 * Math.sin((2 * Math.PI * 440 * i) / sampleRate)
  }
  const result: DetectedNote[] = []
  for (let from = 0; from < input.length; from += blockSize) {
    const block = audioBlock(input, from)
    assert.ok(block.samples.length <= blockSize + 2 * sampleRate)
    assert.notEqual(block.samples.buffer, input.buffer)
    appendBlock(result, detectMelody(block.samples, sampleRate, 0.5, 100), block)
  }
  assert.equal(result.length, 1)
  assert.equal(result[0].midi, 69)
  assert.ok(Math.abs(result[0].start - 29) < 0.02)
  assert.equal(result[0].start + result[0].duration, 61)
})

test('chunk overlap preserves re-attacks, simultaneous notes, and notes beginning on the cut', () => {
  const samples = new Float32Array(blockSize + 2 * sampleRate)
  const note = (midi: number, start: number, duration: number) => ({
    midi,
    start,
    duration,
    velocity: 80,
  })
  const result: DetectedNote[] = []
  appendBlock(result, [note(60, 29, 2), note(64, 29.5, 0.7), note(67, 30, 1)], audioBlock(samples, 0))
  appendBlock(
    result,
    [note(60, 0, 3), note(64, 0.5, 0.7), note(67, 1, 1), note(64, 1.3, 0.5)],
    audioBlock(samples, blockSize),
  )
  assert.deepEqual(
    result.map((n) => [n.midi, n.start, Math.round(n.duration * 100)]),
    [
      [60, 29, 300],
      [64, 29.5, 70],
      [67, 30, 100],
      [64, 30.3, 50],
    ],
  )
})
