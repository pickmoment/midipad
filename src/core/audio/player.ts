import { secondsToTick, tickToSeconds } from '../midi/tempo'
import { clamp, type Project, type Track } from '../model'
import { Synth, master } from './synth'
import { makeScore, CLICK, DRUMS } from './score'
let volume = 0.8
let live: { ctx: AudioContext; output: GainNode; bus: GainNode; keyboard: Synth } | undefined
function unlock() {
  if (!live) {
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    const output = ctx.createGain()
    output.gain.value = volume
    output.connect(ctx.destination)
    const bus = master(ctx, output)
    live = { ctx, output, bus, keyboard: new Synth(ctx, bus) }
  }
  if (live.ctx.state !== 'running') void live.ctx.resume()
  return live
}

let cancel: (() => void) | undefined
function stop() {
  cancel?.()
  cancel = undefined
}

function play(
  p: Project,
  startTick: number,
  endTick: number,
  loop: boolean,
  metronome: boolean,
  onTick: (tick: number) => void,
  onEnd: () => void,
  repeatFrom = startTick,
) {
  stop()
  // A resumed section plays its remaining beats once, then loops the full range.
  const first = loop ? repeatFrom : startTick
  const offset = tickToSeconds(p, first)
  const skipped = tickToSeconds(p, startTick) - offset
  const length = tickToSeconds(p, endTick) - offset
  if (!(length > 0)) return onEnd()
  // A seek to within a few ticks of the end must not create a sub-ms loop.
  if (length < 0.025) loop = false
  const { ctx, bus } = unlock()
  const synth = new Synth(ctx, bus)
  const cues = makeScore(p, first, endTick)
  const initial = skipped ? makeScore(p, startTick, endTick) : cues
  const origin = ctx.currentTime + 0.022 - skipped
  let cycle = 0,
    next = 0
  // Only schedule clicks up to the lookahead boundary. Recording can have
  // an open-ended transport without allocating a beat array.
  const beat = (p.ppq * 4) / p.denominator
  const firstBeat = Math.ceil(first / beat)
  let clickCycle = 0,
    click = Math.ceil(startTick / beat)
  function clicks(now: number, elapsed: number) {
    if (firstBeat * beat >= endTick) return
    const current = Math.floor(elapsed / length)
    if (clickCycle < current) {
      clickCycle = current
      click = firstBeat
    }
    for (let count = 0; count < 16; count++) {
      if (click * beat >= endTick) {
        if (!loop) break
        clickCycle++
        click = firstBeat
      }
      const base = origin + (clickCycle ? clickCycle * length : 0)
      const due = base + tickToSeconds(p, click * beat) - offset
      if (due > now + 0.13) break
      if (due >= now - 0.06) {
        synth.sound(
          {
            time: due,
            duration: 0.04,
            program: CLICK,
            pitch: click % p.numerator === 0 ? 1500 : 980,
            velocity: 88,
            pan: 0,
          },
          Math.max(now, due),
        )
      }
      click = Math.max(click + 1, Math.ceil(secondsToTick(p, offset + now - base) / beat))
    }
  }
  // Schedule ahead against the audio clock. Timer drift never moves a note.
  function pump() {
    const now = ctx.currentTime
    const elapsed = Math.max(skipped, now - origin)
    if (!loop && elapsed >= length) {
      clearInterval(timer)
      cancel = undefined
      onTick(endTick)
      onEnd()
      return
    }
    if (metronome) clicks(now, elapsed)
    if (loop && cycle < Math.floor(elapsed / length)) {
      cycle = Math.floor(elapsed / length)
      next = 0
    }
    while (cues.length) {
      if (next >= (cycle ? cues : initial).length) {
        if (!loop) break
        next = 0
        cycle++
      }
      const cue = (cycle ? cues : initial)[next]
      const due = origin + (cycle ? cycle * length : skipped) + cue.time
      if (due > now + 0.13) break
      if (due >= now - 0.06) synth.sound(cue, Math.max(due, now))
      next++
    }
    onTick(secondsToTick(p, offset + (loop ? elapsed % length : elapsed)))
  }
  const timer = setInterval(pump, 22)
  cancel = () => {
    clearInterval(timer)
    synth.stop()
  }
  pump()
}

export const audio = {
  play,
  stop,
  playSamples(samples: Float32Array, sampleRate: number, onEnd: () => void) {
    stop()
    const { ctx, output } = unlock()
    const source = ctx.createBufferSource()
    const buffer = ctx.createBuffer(1, samples.length, sampleRate)
    buffer.getChannelData(0).set(samples)
    source.buffer = buffer
    source.connect(output)
    source.onended = () => {
      cancel = undefined
      onEnd()
    }
    source.start()
    cancel = () => {
      source.onended = null
      source.stop()
    }
  },
  setVolume(value: number) {
    volume = clamp(value, 0, 1)
    if (live) live.output.gain.setTargetAtTime(volume, live.ctx.currentTime, 0.012)
  },
  preview(track: Track, pitch: number, velocity: number, durationSeconds = 0.45) {
    const { ctx, keyboard } = unlock()
    return keyboard.sound(
      {
        time: 0,
        duration: durationSeconds,
        pitch,
        velocity,
        pan: 0,
        level: track.volume ?? 1,
        program: track.channel === 9 ? DRUMS : track.program,
      },
      ctx.currentTime,
    )
  },
}
