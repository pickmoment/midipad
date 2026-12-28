import { useMemo } from 'react'
import type { Note } from '@/core/model'
import type { Props } from './types'
import type { Viewport } from './useViewport'

// Keep notes crossing the left edge, including minimum-width blocks and velocity markers.
function inWindow(notes: Note[], left: number, right: number, px: number) {
  const start = left - 5 / px
  const end = right + 1 / px
  return notes.filter((n) => n.start <= end && n.start + n.duration >= start)
}

export function useVisibleNotes(
  { p: project, t: track, ghost }: Props,
  { left, grid, px }: Viewport,
  notes: Note[],
) {
  const right = left + grid / px
  const visible = useMemo(() => inWindow(notes, left, right, px), [notes, left, right, px])
  const ghosts = useMemo(() => {
    if (!ghost) return []
    return project.tracks
      .filter((other) => other.id !== track.id && other.channel !== 9 && !other.muted)
      .map((other) => ({ color: other.color, notes: inWindow(other.notes, left, right, px) }))
  }, [ghost, project.tracks, track.id, left, right, px])
  return { visible, ghosts }
}
