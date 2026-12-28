import { sampleRate, type DetectedNote } from './types'

export const blockSize = 30 * sampleRate
const context = sampleRate

// Include one second on either side so attacks and releases near a cut
// are evaluated with their neighbours. Transfer just this block to the worker.
export function audioBlock(samples: Float32Array, from: number) {
  const to = Math.min(samples.length, from + blockSize)
  const first = Math.max(0, from - context)
  return {
    samples: samples.slice(first, to + context),
    offset: first / sampleRate,
    start: from / sampleRate,
    end: to / sampleRate,
  }
}

type Block = ReturnType<typeof audioBlock>

export function appendBlock(result: DetectedNote[], notes: DetectedNote[], block: Block) {
  const boundary = new Map<number, DetectedNote>()
  // Only the preceding second of lookahead can overlap new notes. A held
  // note may have started much earlier, so inspect the ends, not the starts.
  for (const note of result) {
    if (note.start + note.duration > block.start) boundary.set(note.midi, note)
  }
  for (const note of notes) {
    const start = block.offset + note.start
    const end = start + note.duration
    if (start >= block.end || end <= block.start) continue
    const previous = boundary.get(note.midi)
    // Frame alignment can shift slightly between windows. Join overlapping
    // predictions for the same attack without merging a later repeated key.
    if (
      previous &&
      start < previous.start + previous.duration &&
      (start <= block.start || Math.abs(start - previous.start) < 0.035)
    ) {
      previous.duration = Math.max(previous.duration, end - previous.start)
      boundary.delete(note.midi)
    } else if (start >= block.start || !previous) {
      result.push({ ...note, start })
    }
  }
}
