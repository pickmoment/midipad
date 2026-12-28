import { createElement } from 'react'
import { Drum, Guitar, Waves, Piano, Music2 } from 'lucide-react'
import type { Track } from '@/core/model'
import { instrument } from '@/core/project'
export function iconOf(t: Track | number) {
  const n = typeof t === 'number' ? t : instrument(t)
  return n === -1 ? Drum : n >= 24 && n < 40 ? Guitar : n >= 80 ? Waves : n < 8 ? Piano : Music2
}
export function TrackIcon({ track }: { track: Track }) {
  return createElement(iconOf(track), { size: 17 })
}
