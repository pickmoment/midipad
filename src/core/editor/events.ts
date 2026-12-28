import type { MidiEvent } from 'midi-file'
import type { Project, Track } from '../model'

export type Kind = 'controller' | 'pitchBend' | 'setTempo'
export type Point = { type: Kind; tick: number; value: number; cc?: number; channel?: number }
export type Located = Point & { source: number; index: number }

export function points(p: Project, track: Track): Located[] {
  const out: Located[] = []
  p.source?.tracks.forEach((events, source) => {
    let tick = 0
    events.forEach((e, index) => {
      tick += e.deltaTime
      const at = { tick, source, index }
      if (e.type === 'setTempo' && tick > 0)
        out.push({ ...at, type: e.type, value: Math.round(60e9 / e.microsecondsPerBeat) / 1000 })
      if (track.sourceIndex !== source) return
      if (e.type === 'controller' || e.type === 'pitchBend')
        out.push({
          ...at,
          type: e.type,
          channel: e.channel,
          value: e.value,
          cc: e.type === 'controller' ? e.controllerType : undefined,
        })
    })
  })
  return out.sort((a, b) => a.tick - b.tick)
}

export function editPoint(p: Project, track: Track, point?: Point, previous?: Located): Project {
  const events: MidiEvent[][] = p.source?.tracks.slice() ?? [
    [
      { type: 'setTempo', deltaTime: 0, microsecondsPerBeat: Math.round(60e6 / p.bpm) },
      {
        type: 'timeSignature',
        deltaTime: 0,
        numerator: p.numerator,
        denominator: p.denominator,
        metronome: 24,
        thirtyseconds: 8,
      },
    ],
  ]
  const tempo = point?.type === 'setTempo'
  // Give new tracks their original positions even if the last track is edited first.
  const linked = p.tracks.map((t) => {
    if (t.sourceIndex !== undefined) return t
    const sourceIndex = events.length
    events.push([{ type: 'programChange', channel: t.channel, programNumber: t.program, deltaTime: 0 }])
    return { ...t, sourceIndex }
  })
  const target = previous?.source ?? (tempo ? 0 : linked.find((t) => t.id === track.id)!.sourceIndex!)
  let tick = 0
  const rows = events[target]
    .map((event, index) => ({ event, index, tick: (tick += event.deltaTime) }))
    .filter((r) => r.index !== previous?.index)
  if (point) {
    const { type, value, cc } = point
    const channel = point.channel ?? track.channel
    const event: MidiEvent =
      type === 'setTempo'
        ? { type, deltaTime: 0, microsecondsPerBeat: Math.round(60e6 / value) }
        : type === 'controller'
          ? { type, channel, deltaTime: 0, value, controllerType: cc! }
          : { type, channel, deltaTime: 0, value }
    rows.push({
      event,
      index: previous?.index ?? -1,
      tick: Math.max(tempo ? 1 : 0, Math.round(point.tick)),
    })
  }
  rows.sort((a, b) => a.tick - b.tick || a.index - b.index)
  const remap = new Map<number, number>()
  tick = 0
  events[target] = rows.map((row, i) => {
    remap.set(row.index, i)
    const deltaTime = row.tick - tick
    tick = row.tick
    return row.event.deltaTime === deltaTime ? row.event : { ...row.event, deltaTime }
  })
  const tracks = linked.map((t) => {
    if (t.sourceIndex !== target) return t
    return {
      ...t,
      notes: t.notes.map((n) => {
        if (!n.sourceOrder) return n
        const order: [number, number] = n.sourceOrder.map((v) =>
          v < 0 ? -1 : (remap.get(v) ?? -1),
        ) as [number, number]
        return { ...n, sourceOrder: order }
      }),
    }
  })
  return {
    ...p,
    tracks,
    source: {
      header: {
        ticksPerBeat: p.ppq,
        format: events.length > 1 ? 1 : (p.source?.header.format ?? 0),
        numTracks: events.length,
      },
      tracks: events,
    },
  }
}
