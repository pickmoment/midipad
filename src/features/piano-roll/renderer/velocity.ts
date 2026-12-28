import type { Note } from '@/core/model'
import type { Props } from '../types'
import type { Viewport } from '../useViewport'
import type { Surface } from './canvas'
export function drawVelocity(
  { c, rect, label }: Surface,
  view: Viewport,
  { t, sel }: Props,
  notes: Note[],
) {
  const { width, keys, bottom, vh, height, grid, toX } = view
  if (vh) {
    rect(0, bottom, width, 30, '#20222a')
    rect(0, bottom, width, 1, '#3a3d47')
    rect(0, bottom + 29, width, 1, '#30323c')
    label('Velocity', 12, bottom + 20, '#c6cad6', '600 11px InterVariable, sans-serif')
    label('127', keys - 30, bottom + 44)
    label('0', keys - 19, height - 10)
    rect(keys - 1, bottom + 30, 1, vh - 30, '#333640')
    rect(keys, bottom + 30 + (vh - 40) / 2, grid, 1, '#2b2d36')
    for (const n of notes) {
      const x = Math.round(toX(n.start)) + 3
      if (x < keys || x > width) continue
      const h = Math.round((n.velocity / 127) * (vh - 46))
      const color = sel.has(n.id) ? '#fff' : t.color
      rect(x - 1, height - 6 - h, 2, h, color + '99')
      c.beginPath()
      c.arc(x, height - 6 - h, 3.3, 0, Math.PI * 2)
      c.fillStyle = color
      c.fill()
    }
  }
}
