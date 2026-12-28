import { type Project, type Track, type Note, barTicks, colors, uid, clamp, DEFAULT_BPM } from './model'
export const instruments: Record<number, string> = {
  0: 'Grand Piano',
  2: 'Electric Grand',
  4: 'Electric Piano',
  6: 'Harpsichord',
  10: 'Music Box',
  11: 'Vibraphone',
  12: 'Marimba',
  16: 'Organ',
  24: 'Acoustic Guitar',
  27: 'Electric Guitar',
  32: 'Upright Bass',
  33: 'Finger Bass',
  38: 'Synth Bass',
  40: 'Violin',
  42: 'Cello',
  48: 'Strings',
  52: 'Choir',
  56: 'Trumpet',
  65: 'Alto Sax',
  73: 'Flute',
  80: 'Square Lead',
  81: 'Saw Lead',
  89: 'Warm Pad',
  91: 'Space Voice',
  98: 'Crystal',
  '-1': 'Drum Kit',
}
export const instrument = (t: Track) => (t.channel === 9 ? -1 : t.program)
export const titleFor = (n: number) => instruments[n] ?? 'GM ' + (n + 1)
export function freeChannel(tracks: Track[]) {
  return (
    Array.from({ length: 16 }, (_, i) => i).find(
      (ch) => ch !== 9 && !tracks.some((t) => t.channel === ch),
    ) ?? 0
  )
}
export function makeTrack(tracks: Track[], program: number, name = titleFor(program)): Track {
  return {
    id: uid(),
    name,
    channel: program === -1 ? 9 : freeChannel(tracks),
    program: Math.max(0, program),
    notes: [],
    muted: false,
    solo: false,
    color:
      colors.find((c) => !tracks.some((t) => t.color === c)) ?? colors[tracks.length % colors.length],
  }
}
export function blank(): Project {
  return {
    name: 'Untitled',
    ppq: 480,
    numerator: 4,
    denominator: 4,
    bpm: DEFAULT_BPM,
    tracks: [makeTrack([], 0, 'Piano')],
  }
}
/** The unpadded duration, including explicit rests and silent sections. */
export function scoreEnd(p: Project) {
  return p.tracks.reduce(
    (max, t) => t.notes.reduce((last, n) => Math.max(last, n.start + n.duration), max),
    Math.max(barTicks(p) * (p.minBars ?? 0), p.sections?.at(-1)?.end ?? 0),
  )
}
export function endTick(p: Project) {
  const bar = barTicks(p)
  return Math.max(1, Math.ceil(scoreEnd(p) / bar)) * bar
}
export const copyNote = (n: Note, delta = 0): Note => ({
  ...n,
  id: uid(),
  start: Math.max(0, n.start + delta),
  sourceOrder: undefined,
})
export const patchTrack = (p: Project, id: string, patch: Partial<Track>): Project => ({
  ...p,
  tracks: p.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
})
export function transform(p: Project, ids: Set<string>, map: (n: Note) => Note | null) {
  return {
    ...p,
    tracks: p.tracks.map((t) =>
      !t.notes.some((n) => ids.has(n.id))
        ? t
        : {
            ...t,
            notes: t.notes.flatMap((n) => {
              if (!ids.has(n.id)) return [n]
              const next = map(n)
              return next
                ? [
                    {
                      ...next,
                      pitch: clamp(Math.round(next.pitch), 0, 127),
                      start: Math.max(Math.round(next.start), 0),
                      duration: Math.max(1, Math.round(next.duration)),
                      velocity: clamp(Math.round(next.velocity), 1, 127),
                    },
                  ]
                : []
            }),
          },
    ),
  }
}
export const drumNames: Record<number, string> = {
  35: 'Kick 2',
  36: 'Kick',
  37: 'Stick',
  38: 'Snare',
  39: 'Clap',
  40: 'Snare 2',
  41: 'Low Tom',
  42: 'Hi-Hat',
  43: 'Floor',
  44: 'Pedal',
  45: 'Tom',
  46: 'Open Hat',
  47: 'Mid Tom',
  48: 'Hi Tom',
  49: 'Crash',
  50: 'Tom 2',
  51: 'Ride',
  52: 'China',
  53: 'Bell',
  54: 'Tamb.',
  55: 'Splash',
  56: 'Cowbell',
}
