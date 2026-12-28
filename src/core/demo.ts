import { blank, makeTrack } from './project'
import { uid, type Project } from './model'
export function demo(): Project {
  const p = blank()
  p.name = 'Midnight Sketch'
  p.bpm = 108
  for (const [name, program] of [
    ['Synth Pad', 89],
    ['Bass', 33],
    ['Drums', -1],
  ] as const)
    p.tracks.push(makeTrack(p.tracks, program, name))
  function put(t: number, pitch: number, start: number, duration: number, velocity: number) {
    p.tracks[t].notes.push({
      id: uid(),
      pitch,
      start: Math.round(start * 480),
      duration: Math.round(duration * 480),
      velocity,
    })
  }
  const melody = [
    [
      [60, 0, 1.5],
      [64, 0.5, 0.5],
      [67, 1, 0.5],
      [69, 1.5, 1],
      [72, 2.5, 0.5],
      [71, 3, 0.5],
      [67, 3.5, 0.5],
    ],
    [
      [65, 0, 1],
      [69, 0.5, 0.5],
      [72, 1, 1],
      [76, 2, 0.5],
      [74, 2.5, 0.5],
      [72, 3, 1],
    ],
    [
      [64, 0, 1.5],
      [67, 0.5, 0.5],
      [72, 1, 0.5],
      [74, 1.5, 1],
      [72, 2.5, 0.5],
      [67, 3, 1],
    ],
    [
      [62, 0, 1],
      [67, 0.5, 0.5],
      [71, 1, 0.5],
      [74, 1.5, 0.5],
      [71, 2, 0.5],
      [69, 2.5, 0.5],
      [67, 3, 1],
    ],
  ]
  const chords = [
    [57, 60, 64],
    [53, 57, 60],
    [55, 60, 64],
    [55, 59, 62],
  ]
  for (let b = 0; b < 8; b++) {
    const offset = b * 4,
      i = b % 4
    for (const [j, [pitch, start, length]] of melody[i].entries()) {
      put(
        0,
        pitch + (b === 7 && j > 4 ? 2 : 0),
        offset + start,
        length,
        [101, 68, 86, 112, 77, 97, 70][(j + b) % 7],
      )
    }
    put(0, [57, 60, 55, 59][i], offset, 2, 80)
    put(0, [60, 57, 60, 55][i], offset + 2, 1.5, 75)
    for (const [voice, pitch] of chords[i].entries())
      put(1, voice === 0 ? pitch - 12 : pitch, offset, 3.92, 49)
    const root = [33, 29, 36, 31][i]
    put(2, root, offset, 1.45, 99)
    put(2, root + 12, offset + 1.5, 0.45, 68)
    put(2, root, offset + 2, 1, 92)
    put(2, root + 7, offset + 3.5, 0.5, 78)
    for (let j = 0; j < 8; j++) put(3, 42, offset + j / 2, 0.15, j % 2 ? 36 : 54)
    for (const j of [0, 2, 2.5]) put(3, 36, offset + j, 0.25, 92)
    for (const j of [1, 3]) put(3, 38, offset + j, 0.25, 78)
  }
  return p
}
