import { writeMidi as encodeMidi, type MidiData, type MidiEvent } from 'midi-file'
import { clamp, type Track, type Project, DEFAULT_BPM } from '../model'
import { scoreEnd } from '../project'
import { displayName, midiText, bpmOf, microsOf, isMusicTrack } from './shared'
interface TimedEvent {
  tick: number
  order: number
  event: MidiEvent
}

function trackEvents(source: MidiEvent[], track?: Track, deleted = false) {
  const result: TimedEvent[] = []
  const originalTicks: number[] = []
  let tick = 0,
    hasProgram = false,
    hasName = false
  source.forEach((event, order) => {
    tick += event.deltaTime
    originalTicks.push(tick)
    if (event.type === 'noteOn' || event.type === 'noteOff') return
    if (
      deleted &&
      event.type !== 'setTempo' &&
      event.type !== 'timeSignature' &&
      event.type !== 'keySignature'
    )
      return
    if (event.type === 'trackName' && track && !hasName) {
      hasName = true
      if (track.name !== displayName(event.text)) event = { ...event, text: midiText(track.name) }
    }
    if (event.type === 'programChange' && track && event.channel === track.channel && !hasProgram) {
      hasProgram = true
      event = { ...event, programNumber: track.program }
    }
    result.push({ tick, order, event })
  })
  if (!track) return result
  if (!hasName) {
    result.push({
      tick: 0,
      order: -2,
      event: { type: 'trackName', deltaTime: 0, text: midiText(track.name) },
    })
  }
  if (!hasProgram && (track.sourceIndex === undefined || track.program !== 0)) {
    result.push({
      tick: 0,
      order: -1,
      event: {
        type: 'programChange',
        deltaTime: 0,
        channel: track.channel,
        programNumber: track.program,
      },
    })
  }
  for (const note of track.notes) {
    const start = Math.max(0, Math.round(note.start))
    const end = start + Math.max(1, Math.round(note.duration))
    const [on, off] = note.sourceOrder ?? [-1, -1]
    const base = {
      deltaTime: 0,
      channel: note.channel ?? track.channel,
      noteNumber: clamp(Math.round(note.pitch), 0, 127),
    }
    result.push(
      {
        tick: start,
        order: originalTicks[on] === start ? on : source.length + 1,
        event: { ...base, type: 'noteOn', velocity: clamp(Math.round(note.velocity), 1, 127) },
      },
      {
        tick: end,
        order: originalTicks[off] === end ? off : -0.5,
        event: { ...base, type: 'noteOff', velocity: note.releaseVelocity ?? 0 },
      },
    )
  }
  return result
}

function toDeltas(events: TimedEvent[]) {
  events.sort((a, b) => a.tick - b.tick || a.order - b.order)
  const result: MidiEvent[] = []
  let last = 0
  for (const { tick, event } of events) {
    if (event.type === 'endOfTrack') continue
    const deltaTime = tick - last
    if (!Number.isSafeInteger(deltaTime) || deltaTime > 0x0fffffff)
      throw new Error('MIDI time out of range')
    result.push({ ...event, deltaTime })
    last = tick
  }
  result.push({ type: 'endOfTrack', deltaTime: (events.at(-1)?.tick ?? last) - last })
  return result
}

// midi-file appends variable-length deltas by copying the accumulated array.
// Encode long tracks in bounded blocks to avoid quadratic export times.
// With running status disabled each block is independently serializable.
function serialize(data: MidiData): Uint8Array<ArrayBuffer> {
  const size = 512
  if (data.tracks.every((track) => track.length <= size)) {
    return new Uint8Array(encodeMidi(data, { running: false }))
  }
  const headerBytes = 14,
    chunkBytes = 8
  const header = new Uint8Array(encodeMidi({ header: data.header, tracks: [] }))
  new DataView(header.buffer).setUint16(10, data.tracks.length)
  const parts = [header]
  for (const events of data.tracks) {
    const chunk = new Uint8Array(chunkBytes)
    chunk.set([0x4d, 0x54, 0x72, 0x6b]) // MTrk
    parts.push(chunk)
    let length = 0
    for (let i = 0; i < events.length; i += size) {
      const block = encodeMidi(
        { header: data.header, tracks: [events.slice(i, i + size)] },
        { running: false },
      )
      const payload = new Uint8Array(block.slice(headerBytes + chunkBytes))
      parts.push(payload)
      length += payload.length
    }
    new DataView(chunk.buffer).setUint32(4, length)
  }
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

export function writeMidi(p: Project): Uint8Array<ArrayBuffer> {
  const tracks: TimedEvent[][] = []
  const source = p.source?.tracks ?? []
  source.forEach((events, i) => {
    const track = p.tracks.find((t) => t.sourceIndex === i)
    // Conductor tracks are hidden, never deleted by editing a music track.
    // If a deleted music track owns tempo changes, keep those separately.
    const deleted = !track && isMusicTrack(events)
    const timed = trackEvents(events, track, deleted)
    if (!deleted || timed.length) tracks.push(timed)
  })
  for (const t of p.tracks) {
    if (t.sourceIndex === undefined || !source[t.sourceIndex]) tracks.push(trackEvents([], t))
  }
  if (!tracks.length) tracks.push([])

  // The readable name comes first for DAWs. A reserved suffix distinguishes
  // editable ranges (including gaps and a silent ending) from ordinary markers.
  if (p.sections?.length) {
    for (const s of p.sections) {
      const text = midiText(`${s.name} [MidiPad:${s.end - s.start}:${s.color}]`)
      tracks[0].push({ tick: s.start, order: -0.75, event: { type: 'marker', deltaTime: 0, text } })
    }
    tracks[0].push({
      tick: Math.ceil(scoreEnd(p)),
      order: Infinity,
      event: { type: 'endOfTrack', deltaTime: 0 },
    })
  }

  // Only the initial tempo and meter are controlled by the toolbar. Preserve
  // subsequent changes and exact source microseconds when BPM is unchanged.
  let tempo: TimedEvent | undefined, meter: TimedEvent | undefined
  for (const events of tracks) {
    for (const entry of events) {
      if (entry.tick !== 0) continue
      if (entry.event.type === 'setTempo') tempo = entry
      if (entry.event.type === 'timeSignature') meter = entry
    }
  }
  if (tempo?.event.type === 'setTempo') {
    if (p.bpm !== bpmOf(tempo.event.microsecondsPerBeat)) {
      tempo.event = { ...tempo.event, microsecondsPerBeat: microsOf(p.bpm) }
    }
  } else if (!p.source || p.bpm !== DEFAULT_BPM) {
    tracks[0].push({
      tick: 0,
      order: -4,
      event: {
        type: 'setTempo',
        deltaTime: 0,
        microsecondsPerBeat: microsOf(p.bpm),
      },
    })
  }
  if (meter?.event.type === 'timeSignature') {
    meter.event = { ...meter.event, numerator: p.numerator, denominator: p.denominator }
  } else if (!p.source || p.numerator !== 4 || p.denominator !== 4) {
    tracks[0].push({
      tick: 0,
      order: -3,
      event: {
        type: 'timeSignature',
        deltaTime: 0,
        numerator: p.numerator,
        denominator: p.denominator,
        metronome: 24,
        thirtyseconds: 8,
      },
    })
  }
  const format = tracks.length === 1 && p.source?.header.format !== 1 ? 0 : 1
  return serialize({
    header: { ticksPerBeat: p.ppq, format, numTracks: tracks.length },
    tracks: tracks.map(toDeltas),
  })
}
