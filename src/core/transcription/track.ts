import { secondsToTick, tickToSeconds } from '../midi/tempo'
import { uid, type Note, type Project } from '../model'
import { makeTrack } from '../project'
import type { DetectedNote } from './types'

export function transcribedTrack(
  project: Project,
  detected: DetectedNote[],
  name: string,
  program: number,
  position: number,
  division: number,
  trim: boolean,
) {
  const track = makeTrack(project.tracks, program, name)
  const sorted = [...detected].sort((a, b) => a.start - b.start)
  const offset = tickToSeconds(project, position) - (trim ? (sorted[0]?.start ?? 0) : 0)
  const step = division ? Math.max(1, (project.ppq * 4) / division) : 1
  function snap(seconds: number) {
    const relative = secondsToTick(project, offset + seconds) - position
    return position + Math.round(Math.round(relative / step) * step)
  }
  const lastByPitch = new Map<number, Note>()
  for (const { midi, start, duration, velocity } of sorted) {
    const at = snap(start)
    const length = Math.max(Math.round(step), snap(start + duration) - at)
    // A second note-on for a sounding key can cause early note-offs in MIDI players.
    const last = lastByPitch.get(midi)
    if (last?.start === at) {
      last.duration = Math.max(last.duration, length)
      last.velocity = Math.max(last.velocity, velocity)
      continue
    }
    if (last) last.duration = Math.min(last.duration, at - last.start)
    const note = { id: uid(), pitch: midi, start: at, duration: length, velocity }
    track.notes.push(note)
    lastByPitch.set(midi, note)
  }
  return track
}
