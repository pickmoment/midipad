import { BasicPitch, outputToNotesPoly } from '@spotify/basic-pitch'
import { modelUrl, weightsUrl } from './modelFiles'
import { engine, loadGraphModel, setBackend, tensor3d } from '@tensorflow/tfjs'
import { clamp } from '../model'
import { sampleRate, type DetectedNote } from './types'

// Basic Pitch 1.0.1 uses 2 s minus one FFT hop, with 15 frames of context
// on either side. Process one window at a time to bound tensor memory.
const fftHop = 256
const windowSize = 2 * sampleRate - fftHop
const padding = 15 * fftHop
const stride = windowSize - 2 * padding

// Each analysis owns a dedicated worker. Keep the model across its blocks,
// then release the entire worker when analysis completes or is cancelled.
let model: BasicPitch | undefined
async function getModel() {
  if (!model) {
    // TF.js 3's WebGL fence polling depends on window, unavailable in a worker.
    await setBackend('cpu')
    // Vite fingerprints both assets, so resolve the weights separately.
    model = new BasicPitch(loadGraphModel(modelUrl, { weightUrlConverter: async () => weightsUrl }))
    await model.model
  }
  return model
}

export async function detectPolyphony(
  samples: Float32Array,
  sensitivity: number,
  minDurationMs: number,
  onProgress?: (fraction: number) => void,
): Promise<DetectedNote[]> {
  const seconds = samples.length / sampleRate
  const minimum = minDurationMs / 1000
  if (seconds < minimum || !samples.some((v) => Math.abs(v) > 0.0001)) {
    onProgress?.(1)
    return []
  }

  const pitch = await getModel()
  const frames: number[][] = []
  const onsets: number[][] = []
  const input = new Float32Array(windowSize)
  let frameSeconds = 0
  onProgress?.(0.03)
  for (let offset = 0; offset < samples.length; offset += stride) {
    const start = offset - padding
    input.fill(0)
    input.set(samples.subarray(Math.max(0, start), start + windowSize), Math.max(0, -start))
    // evaluateSingleFrame is asynchronous, so tf.tidy can't wrap it.
    engine().startScope()
    try {
      const batch = tensor3d(input, [1, windowSize, 1])
      const [f, o] = await pitch.evaluateSingleFrame(batch, 0)
      const values = await pitch.unwrapOutput(f).array()
      frameSeconds = stride / sampleRate / values.length
      const count = Math.ceil((seconds - offset / sampleRate) / frameSeconds)
      frames.push(...values.slice(0, count))
      onsets.push(...(await pitch.unwrapOutput(o).array()).slice(0, count))
    } finally {
      engine().endScope()
    }
    onProgress?.(0.03 + 0.92 * Math.min(1, (offset + stride) / samples.length))
  }

  // Use the model's own onset predictions. Inferring more onsets from energy
  // jumps can split held notes at window boundaries. Skip the optional
  // quadratic residual-energy search so long clips stay responsive.
  const notes = outputToNotesPoly(
    frames,
    onsets,
    0.75 - sensitivity * 0.5,
    0.7 - sensitivity * 0.5,
    Math.max(0, Math.ceil(minimum / frameSeconds) - 1),
    false,
    null,
    null,
    false,
  )
  const detected = notes
    .map(({ pitchMidi, amplitude, startFrame, durationFrames }) => ({
      midi: pitchMidi,
      start: startFrame * frameSeconds,
      duration: Math.min(durationFrames * frameSeconds, seconds - startFrame * frameSeconds),
      velocity: clamp(Math.round(amplitude * 127), 1, 127),
    }))
    .filter((note) => note.duration >= minimum)
    .sort((a, b) => a.start - b.start || a.midi - b.midi)
  onProgress?.(1)
  return detected
}
