import { clamp } from '../model'
import type { DetectedNote } from './types'

const framesPerSecond = 100

// YIN's cumulative mean normalized difference. The first convincing minimum
// estimates the fundamental period. Interpolate it for sub-sample precision.
function pitch(frame: Float32Array, rate: number, threshold: number) {
  const size = frame.length / 2
  const minPeriod = Math.floor(rate / 1600)
  let sum = 0
  let left = 1
  let middle = 1
  for (let lag = 1; lag <= size; lag++) {
    let difference = 0
    const start = (size - lag) >> 1
    for (let i = start; i < start + size; i++) {
      const delta = frame[i] - frame[i + lag]
      difference += delta * delta
    }
    sum += difference
    const right = sum ? (difference * lag) / sum : 1
    if (lag > minPeriod && middle < threshold && middle <= left && middle < right) {
      const period = lag - 1 + (left - right) / (2 * (left + right - 2 * middle))
      return 69 + 12 * Math.log2(rate / period / 440)
    }
    left = middle
    middle = right
  }
  return 0
}

export function detectMelody(
  samples: Float32Array,
  sampleRate: number,
  sensitivity: number,
  minDurationMs: number,
  onProgress?: (fraction: number) => void,
): DetectedNote[] {
  // Average adjacent samples to keep the quadratic pitch search near 11 kHz.
  const stride = Math.max(1, Math.round(sampleRate / 11025))
  const rate = sampleRate / stride
  const frame = new Float32Array(2 * (Math.ceil(rate / 60) + 1))
  const width = frame.length * stride
  if (samples.length < width || samples.length * 1000 < minDurationMs * sampleRate) {
    onProgress?.(1)
    return []
  }
  const duration = samples.length / sampleRate
  const count = Math.ceil(duration * framesPerSecond)
  const pitches = new Float32Array(count)
  const levels = new Float32Array(count)
  const floor = 0.02 * 10 ** (-2 * sensitivity)
  for (let t = 0; t < count; t++) {
    if (t % 50 === 0) onProgress?.(t / count)
    const center = Math.round(((t + 0.5) * sampleRate) / framesPerSecond)
    let index = clamp(center - width / 2, 0, samples.length - width)
    let energy = 0
    for (let i = 0; i < frame.length; i++) {
      let sum = 0
      for (let j = 0; j < stride; j++) sum += samples[index++]
      frame[i] = sum / stride
      energy += frame[i] ** 2
    }
    levels[t] = Math.sqrt(energy / frame.length)
    if (levels[t] >= floor) pitches[t] = pitch(frame, rate, 0.08 + 0.2 * sensitivity)
  }

  const notes: DetectedNote[] = []
  let midi = 0
  let start = 0
  let end = 0
  let peak = 0
  function finish() {
    const seconds = Math.min(end / framesPerSecond, duration) - start / framesPerSecond
    if (midi && Math.round(seconds * 1000) >= minDurationMs) {
      const velocity = clamp(Math.round(118 + 40 * Math.log10(peak)), 1, 127)
      notes.push({ midi, start: start / framesPerSecond, duration: seconds, velocity })
    }
  }
  for (let t = 0; t < count; t++) {
    // A three-frame median removes isolated pitch errors. Keep singing vibrato
    // on the same key and bridge at most 20 ms of missing pitch.
    const a = pitches[t - 1] ?? pitches[t]
    const b = pitches[t]
    const c = pitches[t + 1] ?? b
    const value = clamp(b, Math.min(a, c), Math.max(a, c))
    if (!value) continue
    if (t - end > 2 || Math.abs(value - midi) > 0.72) {
      finish()
      midi = Math.round(value)
      start = t
      peak = 0
    }
    peak = Math.max(peak, levels[t])
    end = t + 1
  }
  finish()
  onProgress?.(1)
  return notes
}
