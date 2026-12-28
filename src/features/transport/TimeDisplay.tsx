import { barTicks } from '@/core/model'
import { useProject } from '@/stores/project'
import { clock } from '@/stores/playback'
import { useStore } from 'zustand'

export default function TimeDisplay() {
  const p = useProject((s) => s.project)
  const positionTick = useStore(clock, (state) => state)
  const bar = barTicks(p),
    beat = bar / p.numerator
  const position = [
    Math.floor(positionTick / bar) + 1,
    Math.floor((positionTick % bar) / beat) + 1,
    Math.floor(positionTick % beat),
  ].map((v, i) => String(v).padStart(i === 2 ? 3 : 2, '0'))
  return (
    <div className="time" title="마디 · 박 · 틱">
      {position[0]}
      <em>:</em>
      {position[1]}
      <em>:</em>
      {position[2]}
    </div>
  )
}
