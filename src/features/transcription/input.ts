import { sampleRate } from '@/core/transcription/types'

export const fileSeconds = 600
export const recordingSeconds = 300
export const fileMB = 100
const recordings = new WeakSet<Blob>()

export async function decodeAudio(blob: Blob): Promise<Float32Array> {
  if (!blob.size) throw new Error('오디오가 비어 있습니다. 파일을 확인하거나 다시 녹음해 주세요.')
  if (blob.size > fileMB * 1_000_000) throw new Error(fileMB + ' MB 이하의 오디오 파일을 선택해 주세요.')

  let audio: AudioBuffer
  try {
    // decodeAudioData resamples to the context's rate, without starting playback.
    const context = new OfflineAudioContext(1, 1, sampleRate)
    audio = await context.decodeAudioData(await blob.arrayBuffer())
  } catch {
    throw new Error('오디오를 읽을 수 없습니다. MP3 또는 WAV 파일로 다시 시도해 주세요.')
  }
  const recording = recordings.has(blob)
  // Allow for encoder padding on a file exactly at the limit, then trim it.
  if (!recording && audio.duration > fileSeconds + 0.1) {
    throw new Error('오디오 길이는 10분까지 지원합니다. 원하는 구간을 잘라서 다시 열어 주세요.')
  }
  const limit = (recording ? recordingSeconds : fileSeconds) * sampleRate
  // Reuse channel zero so a ten-minute recording doesn't need another 53 MB buffer.
  const samples = audio.getChannelData(0).subarray(0, limit)
  for (let channel = 1; channel < audio.numberOfChannels; channel++) {
    const data = audio.getChannelData(channel)
    for (let i = 0; i < samples.length; i++) samples[i] += data[i]
  }
  if (audio.numberOfChannels > 1)
    for (let i = 0; i < samples.length; i++) samples[i] /= audio.numberOfChannels
  return samples
}

export function canRecord() {
  return (
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== 'undefined'
  )
}

export async function startRecording(onEnded: (result: Blob | Error) => void) {
  if (!canRecord()) throw new Error('녹음을 지원하는 브라우저에서 HTTPS 또는 localhost로 접속해 주세요.')
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      throw new Error('브라우저와 기기 설정에서 마이크 사용을 허용해 주세요.')
    }
    throw new Error(
      '마이크에 연결할 수 없습니다. 연결 상태와 다른 앱의 마이크 사용 여부를 확인해 주세요.',
    )
  }

  let recorder: MediaRecorder
  let timer: ReturnType<typeof setTimeout> | undefined
  const chunks: Blob[] = []
  let finished = false
  function release() {
    clearTimeout(timer)
    for (const track of stream.getTracks()) {
      if (track.readyState !== 'ended') track.stop()
    }
  }
  function finish(error?: Error) {
    release()
    if (finished) return
    finished = true
    if (error) return onEnded(error)
    const blob = new Blob(chunks, { type: recorder.mimeType })
    recordings.add(blob)
    onEnded(blob)
  }
  function stop() {
    if (recorder.state !== 'inactive') recorder.stop()
    release()
  }
  try {
    recorder = new MediaRecorder(stream)
    recorder.ondataavailable = ({ data }) => chunks.push(data)
    recorder.onerror = () =>
      finish(new Error('녹음이 중단되었습니다. 마이크를 확인하고 다시 시도해 주세요.'))
    recorder.onstop = () => finish()
    recorder.start()
    timer = setTimeout(stop, recordingSeconds * 1000)
  } catch {
    release()
    throw new Error('녹음을 시작할 수 없습니다. 다른 브라우저에서 시도하거나 오디오 파일을 열어 주세요.')
  }
  return {
    stop,
    cancel() {
      finished = true
      stop()
    },
  }
}
