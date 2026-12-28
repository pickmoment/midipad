/** Times are in seconds from the start of the recording. */
export interface DetectedNote {
  midi: number
  start: number
  duration: number
  velocity: number
}

export type Mode = 'melody' | 'polyphony'
export const sampleRate = 22050

export interface Analysis {
  samples: Float32Array
  mode: Mode
  sensitivity: number
  minDurationMs: number
}

export type Result = { progress: number } | { notes: DetectedNote[] } | { error: string }
