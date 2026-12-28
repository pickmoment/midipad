import { clamp } from '../model'
import { type Cue, DRUMS, CLICK } from './score'
// Harmonic amplitudes, attack, decay time constant, sustain, release and detuning.
type Voice = [number[], number, number, number, number, number]
const piano: Voice = [[1, 0.43, 0.15, 0.08, 0.03], 0.003, 0.68, 0, 0.26, 2.5]
const electric: Voice = [[1, 0.15, 0.25, 0, 0.07], 0.004, 0.87, 0, 0.24, 4]
const guitar: Voice = [[1, 0.58, 0.15, 0.21, 0.08, 0.06], 0.003, 0.42, 0, 0.15, 1]
const bell: Voice = [[1, 0.04, 0.14, 0.01, 0.15, 0, 0.06], 0.003, 0.34, 0, 0.55, 0]
const families: Voice[] = [
  piano,
  bell,
  [[1, 0.65, 0.33, 0.44, 0, 0, 0.15, 0.17], 0.009, 0.2, 0.78, 0.09, 0], // organ
  guitar,
  [[1, 0.48, 0.21, 0.09], 0.004, 0.36, 0.24, 0.12, 0], // bass
  [[1, 0.6, 0.38, 0.27, 0.15, 0.14, 0.1, 0.08], 0.052, 0.3, 0.74, 0.33, 7], // strings
  [[1, 0.63, 0.44, 0.28, 0.15, 0.09, 0.04], 0.11, 0.47, 0.84, 0.52, 11], // ensemble
  [[0.76, 1, 0.64, 0.5, 0.29, 0.19, 0.09], 0.034, 0.12, 0.67, 0.16, 3], // brass
  [[1, 0.24, 0.52, 0.11, 0.17, 0.035, 0.04], 0.024, 0.14, 0.72, 0.13, 0], // reed
  [[1, 0.22, 0.06, 0.02], 0.03, 0.21, 0.63, 0.19, 1], // flute
  [[1, 0, 0.33, 0, 0.2, 0, 0.14, 0, 0.11], 0.008, 0.12, 0.56, 0.16, 4], // lead
  [[1, 0.51, 0.25, 0.21, 0.13, 0.08, 0.04], 0.18, 0.8, 0.82, 0.72, 13], // pad
  [[1, 0.28, 0, 0.33, 0.02, 0.17, 0, 0.12], 0.06, 0.55, 0.28, 0.66, 9],
  guitar,
  bell,
  electric,
]

// Individual presets for the instrument picker. Other programs fall back
// to the corresponding eight-instrument General MIDI family.
const presets: Record<number, Voice> = {
  2: [[1, 0.6, 0.13, 0.29, 0.15, 0.1], 0.003, 0.9, 0, 0.32, 6],
  4: electric,
  5: electric,
  6: [[1, 0.72, 0.43, 0.3, 0.2, 0.18, 0.12, 0.11], 0.002, 0.45, 0, 0.09, 2],
  10: [[1, 0.05, 0.11, 0.005, 0.3, 0.06], 0.002, 0.58, 0, 0.75, 2],
  11: bell,
  12: [[1, 0.01, 0.025, 0.14], 0.003, 0.18, 0, 0.19, 0],
  27: [[1, 0.42, 0.39, 0.27, 0.35, 0.16, 0.12], 0.005, 0.88, 0.12, 0.15, 6],
  32: [[1, 0.32, 0.15, 0.12, 0.06], 0.007, 0.36, 0, 0.14, 0],
  38: [[1, 0.85, 0.36, 0.22, 0.15], 0.002, 0.13, 0.46, 0.11, 8],
  42: [[1, 0.65, 0.32, 0.16, 0.23, 0.05], 0.066, 0.33, 0.67, 0.31, 4],
  45: guitar,
  46: guitar,
  52: [[1, 0.34, 0.16, 0.36, 0.22], 0.15, 0.6, 0.66, 0.63, 9],
  81: [[1, 0.5, 0.33, 0.25, 0.2, 0.166, 0.14, 0.125], 0.009, 0.12, 0.52, 0.15, 4],
  91: [[1, 0.18, 0.045, 0.22, 0.09, 0.06], 0.22, 0.9, 0.61, 0.85, 9],
}

export class Synth {
  private ctx: BaseAudioContext
  readonly output: GainNode
  private noise: AudioBuffer
  private waves = new Map<Voice, PeriodicWave>()
  private sources = new Set<AudioScheduledSourceNode>()

  constructor(ctx: BaseAudioContext, destination: AudioNode) {
    this.ctx = ctx
    this.output = ctx.createGain()
    this.output.connect(destination)
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }

  stop() {
    const now = this.ctx.currentTime
    this.output.gain.setTargetAtTime(0, now, 0.004)
    for (const source of this.sources) source.stop(now + 0.025)
    this.sources.clear()
    setTimeout(() => this.output.disconnect(), 80)
  }

  private start(source: AudioScheduledSourceNode, time: number, end: number) {
    this.sources.add(source)
    source.onended = () => this.sources.delete(source)
    source.start(time)
    source.stop(end)
    return source
  }

  private hit(out: AudioNode, at: number, duration: number, gain: number, freq: number, endFreq = 0) {
    const ctx = this.ctx
    const env = ctx.createGain()
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(gain, at + 0.002)
    env.gain.exponentialRampToValueAtTime(0.00001, at + duration)
    env.connect(out)
    if (freq > 0) {
      const osc = ctx.createOscillator()
      osc.frequency.setValueAtTime(freq, at)
      if (endFreq > 0) osc.frequency.exponentialRampToValueAtTime(endFreq, at + duration * 0.28)
      osc.connect(env)
      this.start(osc, at, at + duration)
    } else {
      const source = ctx.createBufferSource()
      source.buffer = this.noise
      const filter = ctx.createBiquadFilter()
      filter.type = 'highpass'
      filter.frequency.value = -freq
      source.connect(filter).connect(env)
      this.start(source, at, at + duration)
    }
  }

  private drum(out: AudioNode, at: number, pitch: number) {
    if (pitch === 35 || pitch === 36) {
      this.hit(out, at, 0.48, 2.1, 154, 43)
      this.hit(out, at, 0.035, 0.65, -3500)
    } else if (pitch === 38 || pitch === 40 || pitch === 39) {
      if (pitch !== 39) this.hit(out, at, 0.22, 0.98, 258, 171)
      else for (let i = 0; i < 3; i++) this.hit(out, at + i * 0.012, 0.065, 1, -920)
      this.hit(out, at, 0.34, 1.3, -1420)
    } else if ([42, 44, 46, 49, 51, 52, 53, 55, 57, 59].includes(pitch)) {
      const length = pitch === 46 ? 0.56 : pitch < 49 ? 0.105 : 1.55
      this.hit(out, at, length, 0.74, pitch < 49 ? -7300 : -5150)
      this.hit(out, at, length * 0.7, 0.105, 4200 + pitch * 12)
    } else {
      const hz = pitch >= 54 || pitch === 37 ? 530 + pitch * 3 : 104 * 2 ** ((pitch - 41) / 12)
      this.hit(out, at, hz > 500 ? 0.11 : 0.39, 1.25, hz * 1.42, hz)
      this.hit(out, at, 0.05, 0.4, -2800)
    }
  }

  sound(cue: Cue, at: number) {
    const ctx = this.ctx
    const level = ctx.createGain()
    const strength = clamp(cue.velocity / 127, 0, 1)
    const amplitude = 0.235 * strength ** 1.32
    level.gain.value = amplitude * (cue.level ?? 1)
    for (const point of cue.levels ?? []) {
      level.gain.setTargetAtTime(amplitude * point.value, at + point.time, 0.005)
    }
    if (cue.pan !== 0) {
      const pan = ctx.createStereoPanner()
      pan.pan.value = cue.pan
      level.connect(pan).connect(this.output)
    } else level.connect(this.output)
    const sustained: AudioScheduledSourceNode[] = []
    if (cue.program === DRUMS) this.drum(level, at, cue.pitch)
    else if (cue.program === CLICK) this.hit(level, at, 0.052, 0.75, cue.pitch)
    else {
      const instrument = presets[cue.program] ?? families[cue.program >> 3] ?? piano
      const [harmonics, rise, decay, sustain, release, detune] = instrument
      let wave = this.waves.get(instrument)
      if (!wave) {
        wave = ctx.createPeriodicWave(
          new Float32Array(harmonics.length + 1),
          new Float32Array([0, ...harmonics]),
        )
        this.waves.set(instrument, wave)
      }
      const freq = 440 * 2 ** ((cue.pitch - 69) / 12)
      const off = at + Math.max(0.022, cue.duration)
      const peak = at + Math.min(rise, (off - at) * 0.8)
      const env = ctx.createGain()
      env.gain.setValueAtTime(0, at)
      env.gain.linearRampToValueAtTime(1, peak)
      env.gain.setTargetAtTime(
        sustain,
        peak,
        decay * (sustain ? 1 : clamp((300 / freq) ** 0.45, 0.28, 2)),
      )
      env.gain.setTargetAtTime(0, off, release / 7)
      env.connect(level)
      const oscillator = (shift: number, gain: number) => {
        const osc = ctx.createOscillator()
        osc.setPeriodicWave(wave)
        osc.frequency.value = freq
        osc.detune.value = shift
        for (const bend of cue.bends ?? []) osc.detune.setValueAtTime(shift + bend.value, at + bend.time)
        const amount = ctx.createGain()
        amount.gain.value = gain
        osc.connect(amount).connect(env)
        sustained.push(this.start(osc, at, off + release))
      }
      oscillator(0, detune ? 0.73 : 1)
      if (detune) oscillator(detune, 0.37)
      if (sustain === 0) {
        // Short upper partial adds a velocity-dependent hammer / pluck transient.
        this.hit(
          level,
          at,
          Math.min(0.27, off - at + 0.065),
          0.38 * strength,
          Math.min(18000, freq * (instrument === bell ? 2.756 : 3.014)),
        )
      }
    }
    return () => {
      if (cue.program === DRUMS) return
      level.gain.setTargetAtTime(0, ctx.currentTime, 0.014)
      for (const osc of sustained) osc.stop(ctx.currentTime + 0.1)
    }
  }
}

export function master(ctx: BaseAudioContext, destination: AudioNode) {
  const input = ctx.createGain()
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -7
  limiter.knee.value = 9
  limiter.ratio.value = 10
  limiter.attack.value = 0.002
  limiter.release.value = 0.16
  input.connect(limiter).connect(destination)
  // A short diffuse stereo room. Generated locally so playback works offline.
  const room = ctx.createConvolver()
  const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 0.56), ctx.sampleRate)
  for (let i = 0; i < 2; i++) {
    const data = impulse.getChannelData(i)
    for (let j = Math.floor(0.013 * ctx.sampleRate); j < data.length; j++) {
      data[j] = (Math.random() * 2 - 1) * (1 - j / data.length) ** 4
    }
  }
  room.buffer = impulse
  const wet = ctx.createGain()
  wet.gain.value = 0.21
  input.connect(room).connect(wet).connect(limiter)
  return input
}
