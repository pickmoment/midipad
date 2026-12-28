import { pitchName, type Note } from '@/core/model'
import { ruler, type Props, type Point } from '../types'
import type { Viewport } from '../useViewport'
import type { Surface } from './canvas'
export function drawNotes(
  { c, rect, label }: Surface,
  view: Viewport,
  { t, sel }: Props,
  notes: Note[],
  ghosts: { color: string; notes: Note[] }[],
  box: [Point, Point] | null,
) {
  const { width, keys, bottom, row, grid, px, toX, toY } = view
  c.save()
  c.beginPath()
  c.rect(keys, ruler, grid, bottom - ruler)
  c.clip()
  function draw(n: Note, color: string, other: boolean) {
    const x = Math.round(toX(n.start)),
      y = toY(n.pitch),
      w = Math.max(4, Math.round(px * n.duration) - 2)
    if (x + w < keys || x > width || y + row < ruler || y >= bottom) return
    const selected = sel.has(n.id) && !other
    c.globalAlpha = other ? 0.23 : selected ? 1 : 0.78 + n.velocity / 570
    rect(x + 1, y + 1, w, row - 2, color, 3)
    c.globalAlpha = 1
    if (selected) {
      c.strokeStyle = '#fff'
      c.lineWidth = 1.7
      c.stroke()
    }
    if (!other && w > 28 && t.channel !== 9)
      label(
        pitchName(n.pitch),
        x + 6,
        y + row / 2 + 3.5,
        '#102125',
        '650 10px InterVariable, sans-serif',
      )
  }
  for (const other of ghosts) for (const n of other.notes) draw(n, other.color, true)
  for (const n of notes) draw(n, t.color, false)
  if (box) {
    const [a, b] = box
    rect(a.x, a.y, b.x - a.x, b.y - a.y, '#63e4bf25')
    c.strokeStyle = '#63e4bf'
    c.lineWidth = 1
    c.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y)
  }
  c.restore()
}
