import type { MidiData, MidiEvent } from 'midi-file'
import { readMidi } from './midi/reader'
import { colors, MAX_NOTES, type Note, type Project, type Track } from './model'
import { checkedSections } from './sections'

const MiB = 1024 * 1024

function check(ok: unknown, message = 'Invalid MidiPad project'): asserts ok {
  if (!ok) throw new Error(message)
}

function integer(n: number, min = 0, max = 127) {
  check(Number.isInteger(n) && n >= min && n <= max)
  return n
}

function label(value: string, fallback: string) {
  check(typeof value === 'string')
  return (
    value
      .replace(/\p{Cc}/gu, ' ')
      .trim()
      .slice(0, 255) || fallback
  )
}

// Events in a project backup may come from JSON, not from the MIDI parser.
// Validate their payload before playback or serialization.
function checkEvent(e: MidiEvent) {
  check(e && typeof e === 'object')
  integer(e.deltaTime, 0, 0x0fffffff)
  if ('channel' in e) integer(e.channel, 0, 15)
  switch (e.type) {
    case 'noteOn':
    case 'noteOff':
      integer(e.noteNumber)
      integer(e.velocity)
      break
    case 'noteAftertouch':
      integer(e.noteNumber)
      integer(e.amount)
      break
    case 'programChange':
      integer(e.programNumber)
      break
    case 'controller':
      integer(e.controllerType)
      integer(e.value)
      break
    case 'channelAftertouch':
      integer(e.amount)
      break
    case 'pitchBend':
      integer(e.value, -8192, 8191)
      break
    case 'channelPrefix':
      integer(e.channel, 0, 15)
      break
    case 'portPrefix':
      integer(e.port, 0, 255)
      break
    case 'sequenceNumber':
      integer(e.number, 0, 65535)
      break
    case 'setTempo':
      integer(e.microsecondsPerBeat, 1, 0xffffff)
      break
    case 'timeSignature':
      integer(e.numerator, 1, 255)
      integer(Math.log2(integer(e.denominator, 1, 128)), 0, 7)
      integer(e.metronome, 0, 255)
      integer(e.thirtyseconds, 0, 255)
      break
    case 'keySignature':
      integer(e.key, -7, 7)
      integer(e.scale, 0, 1)
      break
    case 'smpteOffset':
      check([24, 25, 26, 29, 30].includes(e.frameRate))
      integer(e.hour, 0, 23)
      integer(e.min, 0, 59)
      integer(e.sec, 0, 59)
      integer(e.frame, 0, 29)
      integer(e.subFrame, 0, 99)
      break
    case 'trackName':
    case 'text':
    case 'copyrightNotice':
    case 'instrumentName':
    case 'lyrics':
    case 'marker':
    case 'cuePoint':
      check(typeof e.text === 'string' && e.text.length <= 65535)
      break
    case 'sysEx':
    case 'endSysEx':
    case 'sequencerSpecific':
    case 'unknownMeta':
      if (e.type === 'unknownMeta') integer(e.metatypeByte, 0, 255)
      check(Array.isArray(e.data))
      for (const byte of e.data) integer(byte, 0, 255)
      break
    case 'endOfTrack':
      break
    default:
      throw new Error('Unknown MIDI event')
  }
  if (
    [
      'noteOn',
      'noteOff',
      'noteAftertouch',
      'programChange',
      'controller',
      'channelAftertouch',
      'pitchBend',
    ].includes(e.type)
  ) {
    check('channel' in e)
  }
}

function checkedSource(source: MidiData, ppq: number): MidiData {
  check(source && source.header && Array.isArray(source.tracks))
  const { format, numTracks, ticksPerBeat } = source.header
  check((format === 0 || format === 1) && ticksPerBeat === ppq)
  check(source.tracks.length === numTracks && numTracks >= 1 && numTracks <= 1024)
  let count = 0
  for (const events of source.tracks) {
    check(Array.isArray(events))
    count += events.length
    check(count <= 600000, 'This file has too many MIDI events')
    for (const event of events) checkEvent(event)
  }
  return { header: { format, numTracks, ticksPerBeat }, tracks: source.tracks }
}

export function checkedProject(p: Project): Project {
  check(p && Array.isArray(p.tracks) && p.tracks.length > 0 && p.tracks.length <= 256)
  const ppq = integer(p.ppq, 1, 32767)
  const numerator = integer(p.numerator, 1, 255)
  const denominator = integer(p.denominator, 1, 128)
  check(Number.isInteger(Math.log2(denominator)))
  check(Number.isFinite(p.bpm) && p.bpm >= 3.57 && p.bpm <= 2000, 'Unsupported tempo')
  const source = p.source === undefined ? undefined : checkedSource(p.source, ppq)
  const sourceIndices = new Set<number>()
  const ids = new Set<string>()
  function unique(id: string) {
    check(typeof id === 'string' && id.length > 0 && id.length <= 128 && !ids.has(id))
    ids.add(id)
    return id
  }
  let count = 0
  const limit = Math.min(0x0fffffff, Math.floor((500000 * ppq * 4) / denominator))
  const tracks = p.tracks.map((t, i): Track => {
    check(t && Array.isArray(t.notes))
    count += t.notes.length
    check(count <= MAX_NOTES, 'This file has too many notes')
    if (t.sourceIndex !== undefined) {
      check(source && !sourceIndices.has(t.sourceIndex))
      sourceIndices.add(integer(t.sourceIndex, 0, source.tracks.length - 1))
    }
    if (t.volume !== undefined) check(Number.isFinite(t.volume) && t.volume >= 0 && t.volume <= 2)
    if (t.generated !== undefined) {
      const g = t.generated
      check(g && (g.source === 'ai' || g.source === 'arranger'))
      check(typeof g.part === 'string' && g.part.length > 0 && g.part.length <= 255)
    }
    return {
      ...(t.generated && { generated: { source: t.generated.source, part: t.generated.part } }),
      id: unique(t.id),
      name: label(t.name, `Track ${i + 1}`),
      color:
        typeof t.color === 'string' && /^#[\da-f]{6}$/i.test(t.color)
          ? t.color
          : colors[i % colors.length],
      program: integer(t.program),
      channel: integer(t.channel, 0, 15),
      muted: t.muted === true,
      solo: t.solo === true,
      volume: t.volume,
      sourceIndex: t.sourceIndex,
      notes: t.notes.map((n): Note => {
        check(n)
        const start = integer(n.start, 0, limit)
        const duration = integer(n.duration, 1, limit - start)
        const note: Note = {
          id: unique(n.id),
          pitch: integer(n.pitch),
          velocity: integer(n.velocity, 1),
          start,
          duration,
        }
        if (n.channel !== undefined) note.channel = integer(n.channel, 0, 15)
        if (n.releaseVelocity !== undefined) note.releaseVelocity = integer(n.releaseVelocity)
        if (n.generated !== undefined) {
          check(typeof n.generated === 'string' && n.generated.length > 0 && n.generated.length <= 512)
          note.generated = n.generated
        }
        if (n.sourceOrder !== undefined) {
          check(Array.isArray(n.sourceOrder) && n.sourceOrder.length === 2)
          note.sourceOrder = [
            integer(n.sourceOrder[0], -1, 600000),
            integer(n.sourceOrder[1], -1, 600000),
          ]
        }
        return note
      }),
    }
  })
  const result: Project = {
    name: label(p.name, 'Untitled'),
    bpm: p.bpm,
    ppq,
    numerator,
    denominator,
    tracks,
    source,
  }
  if (p.keyName !== undefined) {
    check(typeof p.keyName === 'string' && /^[A-G][#b]? (Major|Minor)$/.test(p.keyName))
    result.keyName = p.keyName
  }
  if (p.minBars !== undefined) result.minBars = integer(p.minBars, 1, 10000)
  if (p.sections !== undefined) {
    const sections = checkedSections(result, p.sections)
    if (sections.length) result.sections = sections
  }
  return result
}

export async function openFile(file: File): Promise<Project> {
  const backup = /\.midipad$/i.test(file.name)
  const maxSize = backup ? 64 : 8
  check(file.size > 0, 'This file is empty')
  check(file.size <= maxSize * MiB, `File exceeds ${maxSize} MB`)
  if (!backup) return checkedProject(readMidi(new Uint8Array(await file.arrayBuffer()), file.name))
  const text = await file.text()
  let project: Project
  try {
    project = JSON.parse(text)
  } catch {
    throw new Error('Invalid MidiPad project')
  }
  return checkedProject(project)
}
