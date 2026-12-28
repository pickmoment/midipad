import { detectMelody } from '@/core/transcription/melody'
import { sampleRate } from '@/core/transcription/types'
import { runDetector } from './runDetector'

runDetector((samples, sensitivity, minDurationMs, update) =>
  detectMelody(samples, sampleRate, sensitivity, minDurationMs, update),
)
