import { Synth, master } from './synth'
import { tickToSeconds } from '../midi/tempo'
import { makeScore } from './score'
import { clamp, type Project } from '../model'
function encodeWav(buffer: AudioBuffer) {
  const left = buffer.getChannelData(0)
  const right = buffer.getChannelData(1)
  const size = left.length * 4
  const wav = new DataView(new ArrayBuffer(44 + size))
  const text = (pos: number, word: string) => {
    for (let i = 0; i < word.length; i++) wav.setUint8(pos + i, word.charCodeAt(i))
  }
  text(0, 'RIFF')
  wav.setUint32(4, 36 + size, true)
  text(8, 'WAVEfmt ')
  wav.setUint32(16, 16, true)
  wav.setUint16(20, 1, true)
  wav.setUint16(22, 2, true)
  wav.setUint32(24, buffer.sampleRate, true)
  wav.setUint32(28, buffer.sampleRate * 4, true)
  wav.setUint16(32, 4, true)
  wav.setUint16(34, 16, true)
  text(36, 'data')
  wav.setUint32(40, size, true)
  for (let i = 0; i < left.length; i++) {
    wav.setInt16(44 + 4 * i, Math.round(clamp(left[i], -1, 1) * 32767), true)
    wav.setInt16(46 + 4 * i, Math.round(clamp(right[i], -1, 1) * 32767), true)
  }
  return new Blob([wav], { type: 'audio/wav' })
}

export async function renderWav(p: Project, endTick: number): Promise<Blob> {
  const rate = 44100
  const duration = tickToSeconds(p, endTick)
  if (duration > 600) throw new Error('WAV export supports up to 10 minutes.')
  const score = makeScore(p, 0, endTick)
  const ctx = new OfflineAudioContext(2, Math.ceil((duration + 1.2) * rate), rate)
  const synth = new Synth(ctx, master(ctx, ctx.destination))
  // Keep the graph bounded for dense files by adding notes as the render advances.
  let next = 0
  function fill(until: number) {
    while (next < score.length && score[next].time < until) {
      const cue = score[next++]
      synth.sound(cue, cue.time)
    }
  }
  const chunks: Promise<void>[] = []
  if (typeof ctx.suspend === 'function') {
    fill(10)
    for (let t = 10; t < duration; t += 10) {
      chunks.push(
        ctx.suspend(t).then(() => {
          fill(t + 10)
          return ctx.resume()
        }),
      )
    }
  } else fill(Infinity)
  const [rendered] = await Promise.all([ctx.startRendering(), ...chunks] as const)
  return encodeWav(rendered)
}
