import type { MidiEvent } from 'midi-file'
import { clamp, colors, uid, type Note, type Track, type Project } from '../model'

export type EditAction =
  | 'quantize'
  | 'humanize'
  | 'legato'
  | 'dedupe'
  | 'overlap'
  | 'reverse'
  | 'stretch'
  | 'length'
  | 'velocity'
  | 'transpose'
  | 'repeat'

// Process each channel independently so a drum hit in a format-0 file
// cannot shorten a sustained piano chord. Equal onsets form one chord.
function adjustEnds(notes: Note[], legato: boolean): Note[] {
  const nextStart = new Map<number, number>()
  const changed = new Map<Note, Note>()
  const sorted = [...notes].sort((a, b) => b.start - a.start)
  const key = (n: Note) => (n.channel ?? 0) * 128 + (legato ? 0 : n.pitch)
  let i = 0
  while (i < sorted.length) {
    const start = sorted[i].start
    const group = i
    while (i < sorted.length && sorted[i].start === start) {
      const note = sorted[i++]
      const end = nextStart.get(key(note))
      if (end !== undefined && (legato || end < note.start + note.duration)) {
        changed.set(note, { ...note, duration: end - start })
      }
    }
    for (let j = group; j < i; j++) nextStart.set(key(sorted[j]), start)
  }
  return notes.map((n) => changed.get(n) ?? n)
}

export function editNotes(notes: Note[], action: EditAction, step: number, amount?: number): Note[] {
  if (!notes.length) return []
  if (amount !== undefined && !Number.isFinite(amount)) return notes
  const grid = Math.max(1, step)
  if (action === 'legato' || action === 'overlap') return adjustEnds(notes, action === 'legato')
  if (action === 'dedupe') {
    const seen = new Set<string>()
    return notes.filter((n) => {
      const key = [n.channel ?? 0, n.pitch, n.start, n.duration].join('/')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }
  const start = notes.reduce((first, n) => Math.min(first, n.start), Infinity)
  const end = notes.reduce((last, n) => Math.max(last, n.start + n.duration), 0)
  if (action === 'repeat') {
    const result = notes.slice()
    const copies = Math.floor(amount ?? 1)
    for (let k = 1; k <= copies; k++) {
      for (const n of notes) {
        result.push({ ...n, id: uid(), start: n.start + (end - start) * k, sourceOrder: undefined })
      }
    }
    return result
  }
  return notes.map((n) => {
    switch (action) {
      case 'quantize':
        return { ...n, start: Math.round(Math.round(n.start / grid) * grid) }
      case 'humanize': {
        const delta = Math.round((Math.random() - 0.5) * Math.min(grid / 5, 40))
        const velocity = n.velocity + Math.round((Math.random() - 0.5) * 16)
        return { ...n, start: Math.max(0, n.start + delta), velocity: clamp(velocity, 1, 127) }
      }
      case 'reverse':
        return { ...n, start: start + end - n.start - n.duration }
      case 'stretch': {
        const ratio = Math.max(0, amount ?? 2)
        // Scale endpoints independently to keep adjacent notes contiguous.
        const offset = Math.round((n.start - start) * ratio)
        const stop = Math.round((n.start + n.duration - start) * ratio)
        return { ...n, start: start + offset, duration: Math.max(1, stop - offset) }
      }
      case 'length':
        return { ...n, duration: Math.max(1, Math.round(amount ?? grid)) }
      case 'velocity':
        return { ...n, velocity: clamp(Math.round(amount ?? 100), 1, 127) }
      case 'transpose':
        return { ...n, pitch: clamp(n.pitch + Math.round(amount ?? 1), 0, 127) }
    }
  })
}

// Keep the original channel's metadata and tempo map in place. Append other
// channels so existing track references and undo snapshots stay valid.
export function splitChannels(project: Project, track: Track): Project {
  const groups = new Map<number, Note[]>()
  for (const n of track.notes) {
    const channel = n.channel ?? track.channel
    const notes = groups.get(channel) ?? []
    notes.push(n)
    groups.set(channel, notes)
  }
  if (groups.size < 2) return project
  const primary = groups.has(track.channel) ? track.channel : groups.keys().next().value!
  const channels = [
    primary,
    ...Array.from(groups.keys())
      .filter((ch) => ch !== primary)
      .sort((a, b) => a - b),
  ]
  const original =
    track.sourceIndex === undefined ? undefined : project.source?.tracks[track.sourceIndex]
  const sourceTracks = project.source?.tracks.slice()
  const parts = channels.map((channel, i): Track => {
    const order = new Map<number, number>()
    const events: MidiEvent[] = []
    let sourceIndex: number | undefined
    if (original && sourceTracks) {
      let elapsed = 0
      original.forEach((e, index) => {
        elapsed += e.deltaTime
        const owner =
          'channel' in e && e.type !== 'channelPrefix' && groups.has(e.channel) ? e.channel : primary
        if (owner !== channel && e.type !== 'endOfTrack' && e.type !== 'portPrefix') return
        order.set(index, events.length)
        events.push({ ...e, deltaTime: elapsed })
        elapsed = 0
      })
      sourceIndex = i === 0 ? track.sourceIndex! : sourceTracks.length
      sourceTracks[sourceIndex] = events
    }
    const program = events.find((e) => e.type === 'programChange')
    const notes = groups.get(channel)!.map((n): Note => ({
      ...n,
      sourceOrder: n.sourceOrder
        ? [order.get(n.sourceOrder[0]) ?? -1, order.get(n.sourceOrder[1]) ?? -1]
        : undefined,
    }))
    return {
      ...track,
      channel,
      sourceIndex,
      notes,
      id: i === 0 ? track.id : uid(),
      name: i === 0 ? track.name : `${track.name} · Ch ${channel + 1}`,
      color: i === 0 ? track.color : colors[(project.tracks.length + i - 1) % colors.length],
      program: channel === track.channel ? track.program : (program?.programNumber ?? 0),
    }
  })
  const source =
    sourceTracks && project.source
      ? {
          header: { ...project.source.header, format: 1 as const, numTracks: sourceTracks.length },
          tracks: sourceTracks,
        }
      : project.source
  return { ...project, source, tracks: project.tracks.flatMap((t) => (t.id === track.id ? parts : [t])) }
}

// Interleave both source event streams in absolute time, then rebuild deltas
// and sourceOrder so later edits and splits keep the same controller timing.
export function mergeTracks(p: Project, primary: Track, secondary: Track): Project {
  if (
    primary.id === secondary.id ||
    ![primary, secondary].every((t) => p.tracks.some((x) => x.id === t.id))
  )
    return p
  const tracks = p.source?.tracks.slice() ?? []
  const pair = [primary, secondary]
  const order = [new Map<number, number>(), new Map<number, number>()]
  const timed: { tick: number; part: number; index: number; event: MidiEvent }[] = []
  let end = 0
  pair.forEach((track, part) => {
    const events = track.sourceIndex === undefined ? [] : tracks[track.sourceIndex]
    let tick = 0,
      hasProgram = false
    const sharedChannel = part === 1 && primary.channel === secondary.channel
    events.forEach((event, index) => {
      tick += event.deltaTime
      if (event.type === 'endOfTrack' || (part === 1 && event.type === 'trackName')) return
      if (event.type === 'programChange' && event.channel === track.channel && !hasProgram) {
        hasProgram = true
        if (sharedChannel && tick === 0) return
        event = { ...event, programNumber: track.program }
      }
      timed.push({ tick, part, index, event })
    })
    end = Math.max(end, tick)
    if (!hasProgram && !sharedChannel) {
      timed.push({
        tick: 0,
        part,
        index: -1,
        event: {
          type: 'programChange',
          channel: track.channel,
          programNumber: track.program,
          deltaTime: 0,
        },
      })
    }
  })
  timed.sort((a, b) => a.tick - b.tick || Number(b.index === -1) - Number(a.index === -1))
  let last = 0
  const events = timed.map(({ tick, part, index, event }, i): MidiEvent => {
    if (index >= 0) order[part].set(index, i)
    const deltaTime = tick - last
    last = tick
    return { ...event, deltaTime }
  })
  events.push({ type: 'endOfTrack', deltaTime: end - last })
  const from = primary.sourceIndex ?? secondary.sourceIndex ?? tracks.length
  const remove = primary.sourceIndex === undefined ? undefined : secondary.sourceIndex
  tracks[from] = events
  if (remove !== undefined) tracks.splice(remove, 1)
  const remap = (index: number) => (remove !== undefined && index > remove ? index - 1 : index)
  const notes = pair.flatMap((t, part) =>
    t.notes.map((n): Note => ({
      ...n,
      channel: n.channel ?? t.channel,
      sourceOrder: n.sourceOrder
        ? [order[part].get(n.sourceOrder[0]) ?? -1, order[part].get(n.sourceOrder[1]) ?? -1]
        : undefined,
    })),
  )
  return {
    ...p,
    source: {
      header: { format: tracks.length > 1 ? 1 : 0, numTracks: tracks.length, ticksPerBeat: p.ppq },
      tracks,
    },
    tracks: p.tracks
      .filter((t) => t.id !== secondary.id)
      .map((t) => {
        if (t.id === primary.id) return { ...primary, sourceIndex: remap(from), notes }
        if (t.sourceIndex === undefined || remap(t.sourceIndex) === t.sourceIndex) return t
        return { ...t, sourceIndex: remap(t.sourceIndex) }
      }),
  }
}
