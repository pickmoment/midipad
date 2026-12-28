import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { decodeAudio, startRecording } from '@/features/transcription/input'

function replace(t: TestContext, object: object, key: string, value: unknown) {
  const previous = Object.getOwnPropertyDescriptor(object, key)
  Object.defineProperty(object, key, { configurable: true, value })
  t.after(() => {
    if (previous) Object.defineProperty(object, key, previous)
    else Reflect.deleteProperty(object, key)
  })
}

test('audio import checks limits and mixes resampled channels to mono', async (t) => {
  const channels = [new Float32Array([1, -1]), new Float32Array([0, 1])]
  let duration = 2 / 22050
  class Context {
    constructor(_channels: number, _length: number, rate: number) {
      assert.equal(rate, 22050)
    }
    async decodeAudioData() {
      return { duration, length: 2, numberOfChannels: 2, getChannelData: (i: number) => channels[i] }
    }
  }
  replace(t, globalThis, 'OfflineAudioContext', Context)
  await assert.rejects(decodeAudio(new Blob()), /비어/)
  const big = new Blob()
  replace(t, big, 'size', 100_000_001)
  await assert.rejects(decodeAudio(big), /100 MB/)
  const blob = new Blob(['audio'])
  replace(t, blob, 'size', 100_000_000)
  duration = 600
  assert.deepEqual(await decodeAudio(blob), new Float32Array([0.5, 0]))
  duration = 601
  await assert.rejects(decodeAudio(blob), /10분/)
})

function microphone(t: TestContext) {
  const track = {
    readyState: 'live',
    stop() {
      this.readyState = 'ended'
    },
  }
  class Recorder {
    state = 'inactive'
    mimeType = 'audio/webm'
    onstop!: () => void
    ondataavailable!: (event: { data: Blob }) => void
    start() {
      this.state = 'recording'
    }
    stop() {
      this.state = 'inactive'
      queueMicrotask(() => {
        this.ondataavailable({ data: new Blob(['audio']) })
        this.onstop()
      })
    }
  }
  replace(t, navigator, 'mediaDevices', { getUserMedia: async () => ({ getTracks: () => [track] }) })
  replace(t, globalThis, 'MediaRecorder', Recorder)
  return track
}

test('recording stops at five minutes and waits for the final data chunk', async (t) => {
  const track = microphone(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const results: (Blob | Error)[] = []
  await startRecording((result) => results.push(result))
  t.mock.timers.tick(299_999)
  assert.equal(track.readyState, 'live')
  t.mock.timers.tick(1)
  assert.equal(track.readyState, 'ended')
  await Promise.resolve()
  assert.equal(results.length, 1)
  assert.ok(results[0] instanceof Blob)
  assert.equal(results[0].type, 'audio/webm')
  assert.equal(await results[0].text(), 'audio')
})

test('cancelling a pending stop discards the recording and releases the microphone', async (t) => {
  const track = microphone(t)
  const recorder = await startRecording(() => assert.fail('received cancelled recording'))
  recorder.stop()
  recorder.cancel()
  await Promise.resolve()
  assert.equal(track.readyState, 'ended')
})

test('microphone is released even if the encoder cannot start', async (t) => {
  const track = microphone(t)
  replace(t, MediaRecorder.prototype, 'start', () => {
    throw new Error('encoder unavailable')
  })
  await assert.rejects(
    startRecording(() => assert.fail()),
    /녹음을 시작/,
  )
  assert.equal(track.readyState, 'ended')
})
