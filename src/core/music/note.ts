import { clamp, uid, type Note } from '../model'
export function makeNote(pitch: number, start: number, duration: number, velocity: number): Note {
  return { id: uid(), pitch, start, duration, velocity: clamp(Math.round(velocity), 1, 127) }
}
