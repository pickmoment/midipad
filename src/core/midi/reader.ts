import { parseMidi, type MidiData, type MidiEvent } from 'midi-file'
import {
  barTicks,
  colors,
  uid,
  type Track,
  type Note,
  type Project,
  type Section,
  DEFAULT_BPM,
} from '../model'
import { scoreEnd } from '../project'
import { checkedSections } from '../sections'
import { displayName, bpmOf, isMusicTrack } from './shared'
function importTrack(events: MidiEvent[], sourceIndex: number, index: number): Track {
  const channel =
    events.find((e) => e.type === 'noteOn')?.channel ??
    events.find((e) => 'channel' in e && e.type !== 'channelPrefix')?.channel ??
    0
  const instrument = events.find((e) => e.type === 'programChange' && e.channel === channel)
  const name =
    displayName(events.find((e) => e.type === 'trackName')?.text ?? '') || `Track ${index + 1}`
  const notes: Note[] = []
  const active = new Map<number, Note[]>()
  let tick = 0
  events.forEach((event, i) => {
    tick += event.deltaTime
    if (event.type !== 'noteOn' && event.type !== 'noteOff') return
    // A format-0 file may play the same pitch simultaneously on several
    // channels. For overlaps on a single channel pair note-offs FIFO.
    const key = event.channel * 128 + event.noteNumber
    const queue = active.get(key) ?? []
    if (event.type === 'noteOn') {
      const note: Note = {
        id: uid(),
        start: tick,
        pitch: event.noteNumber,
        velocity: event.velocity,
        duration: 1,
        channel: event.channel,
        sourceOrder: [i, -1],
      }
      notes.push(note)
      queue.push(note)
      active.set(key, queue)
    } else {
      const note = queue.shift()
      if (!note) return
      note.duration = Math.max(1, tick - note.start)
      note.releaseVelocity = event.velocity
      note.sourceOrder![1] = i
    }
  })
  for (const queue of active.values()) {
    for (const note of queue) note.duration = Math.max(1, tick - note.start)
  }
  return {
    id: uid(),
    sourceIndex,
    notes,
    name,
    channel,
    muted: false,
    solo: false,
    color: colors[index % colors.length],
    program: instrument?.type === 'programChange' ? instrument.programNumber : 0,
  }
}

// Remove only successfully decoded MidiPad markers. This happens before
// importTrack assigns sourceOrder, so re-export never doubles a marker.
function takeMarkers(p: Project, events: MidiEvent[]) {
  const sections: Section[] = []
  const remaining: MidiEvent[] = []
  let tick = 0,
    skipped = 0
  for (const e of events) {
    tick += e.deltaTime
    if (e.type === 'marker') {
      const m = /^(.+) \[MidiPad:(\d+):(#[\da-f]{6})\]$/i.exec(displayName(e.text))
      if (m) {
        sections.push({ id: uid(), start: tick, end: tick + Number(m[2]), name: m[1], color: m[3] })
        skipped += e.deltaTime
        continue
      }
    }
    if (skipped + e.deltaTime > 0x0fffffff) return events
    remaining.push(skipped ? { ...e, deltaTime: e.deltaTime + skipped } : e)
    skipped = 0
  }
  if (!sections.length) return events
  try {
    p.sections = checkedSections(p, sections)
    return remaining
  } catch {
    return events
  }
}

export function readMidi(bytes: Uint8Array, name: string): Project {
  let source: MidiData
  try {
    // midi-file tolerates truncated chunk payloads. Reject incomplete imports
    // rather than replacing the editor contents with a partial project.
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
    const trackCount = view.getUint16(10)
    let offset = 8 + view.getUint32(4)
    if (offset < 14) throw new Error()
    for (let i = 0; i < trackCount; i++) {
      offset += 8 + view.getUint32(offset + 4)
      if (offset > bytes.length) throw new Error()
    }
    source = parseMidi(bytes)
  } catch {
    throw new Error('Invalid MIDI file')
  }
  const { header, tracks } = source
  if (header.format !== 0 && header.format !== 1)
    throw new Error('Only MIDI formats 0 and 1 are supported')
  if (!header.ticksPerBeat) throw new Error('SMPTE timing is not supported')
  if (!tracks.length || tracks.length !== header.numTracks) throw new Error('Missing MIDI tracks')
  const project: Project = {
    name: name.replace(/\.midi?$/i, ''),
    source,
    tracks: [],
    ppq: header.ticksPerBeat,
    bpm: DEFAULT_BPM,
    numerator: 4,
    denominator: 4,
  }
  let ending = 0
  tracks.forEach((events, index) => {
    let tick = 0
    for (const e of events) {
      tick += e.deltaTime
      if (e.deltaTime < 0 || e.deltaTime > 0x0fffffff) throw new Error('Invalid MIDI timing')
      if (e.type === 'setTempo') {
        if (!e.microsecondsPerBeat) throw new Error('Invalid MIDI tempo')
        if (!tick) project.bpm = bpmOf(e.microsecondsPerBeat)
      }
      if (e.type === 'timeSignature') {
        if (!e.numerator || e.denominator <= 0) throw new Error('Invalid MIDI time signature')
        if (!tick) {
          project.numerator = e.numerator
          project.denominator = e.denominator
        }
      }
      // Keep SysEx and unknown metadata serializable through JSON autosaves.
      if ('data' in e) e.data = Array.from(e.data)
      if (index === 0 && e.type === 'endOfTrack') ending = tick
    }
  })
  if (tracks[0].some((e) => e.type === 'marker')) tracks[0] = takeMarkers(project, tracks[0])
  tracks.forEach((events, index) => {
    if (isMusicTrack(events)) project.tracks.push(importTrack(events, index, project.tracks.length))
  })
  if (!project.tracks.length) project.tracks.push(importTrack(tracks[0], 0, 0))
  if (project.sections && ending > scoreEnd(project)) {
    const bars = ending / barTicks(project)
    if (Number.isInteger(bars) && bars <= 10000) project.minBars = bars
  }
  return project
}
