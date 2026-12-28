import type { Analysis, DetectedNote, Result } from '@/core/transcription/types'

type Detector = (
  samples: Float32Array,
  sensitivity: number,
  minDurationMs: number,
  update: (fraction: number) => void,
) => DetectedNote[] | Promise<DetectedNote[]>

const send = (result: Result) => self.postMessage(result)

export function runDetector(detect: Detector) {
  self.onmessage = async ({ data }: MessageEvent<Analysis>) => {
    const { samples, sensitivity, minDurationMs, mode } = data
    let last = -1
    function update(fraction: number) {
      const progress = Math.round(fraction * 100)
      if (progress > last) send({ progress })
      last = progress
    }
    try {
      send({ notes: await detect(samples, sensitivity, minDurationMs, update) })
    } catch {
      send({
        error:
          mode === 'polyphony'
            ? '화음 분석에 실패했습니다. 환경 설정에서 AI 모델을 확인하거나 단일 멜로디로 시도해 주세요.'
            : '멜로디 분석에 실패했습니다. 다른 녹음으로 시도해 주세요.',
      })
    }
  }
}
