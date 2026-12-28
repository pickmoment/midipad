import { pitchName } from '@/core/model'
import { drumNames } from '@/core/project'
import { scalePitches } from '@/core/music/scales'
import { ruler, black, white, type Props } from '../types'
import type { Viewport } from '../useViewport'
import type { Surface } from './canvas'

export function drawGrid(
  { c, d, rect, label }: Surface,
  view: Viewport,
  { p: project, t, step, root, mode, scale }: Props,
  hover: number,
  held: Set<number>,
) {
  const {
    width,
    height,
    vh,
    top,
    keys,
    rows,
    toY,
    row,
    blackWidth,
    splitY,
    bottom,
    bar,
    px,
    at,
    toX,
    left,
  } = view
  rect(0, 0, width, height, '#191b21')
  rect(0, bottom, width, vh, '#191b21')
  const scaleKeys = scalePitches(root, mode)
  c.save()
  c.beginPath()
  c.rect(0, ruler, width, bottom - ruler)
  c.clip()
  const drum = t.channel === 9
  const lit = (pitch: number) => held.has(pitch) || pitch === hover
  const divider = (y: number) => rect(0, Math.round(y * d) / d, keys, 1, '#adb1bd')
  if (!drum) rect(0, ruler, keys, bottom - ruler, white)
  for (let pitch = top; pitch >= Math.max(0, top - rows - 1); pitch--) {
    const y = toY(pitch),
      b = black(pitch)
    const active = lit(pitch)
    const startX = drum ? 0 : keys
    rect(
      startX,
      y,
      width - startX,
      row,
      active ? '#2e353c' : (scale ? !scaleKeys.includes(pitch % 12) : b) ? '#1c1e25' : '#23252d',
    )
    rect(startX, y + row - 1, width - startX, 1, pitch % 12 === 0 ? '#3d404b' : '#191b22')
    if (drum) {
      rect(0, y, keys - 1, row - 1, active ? t.color : '#30333d')
      label(drumNames[pitch] ?? pitchName(pitch), 4, y + row / 2 + 4, active ? '#111' : white)
    } else if (b) {
      const split = splitY(pitch)
      if (lit(pitch + 1)) rect(0, y, keys, split - y, t.color)
      if (lit(pitch - 1)) rect(0, split, keys, y + row - split, t.color)
      divider(split)
      rect(-4, y, blackWidth + 4, row, '#101117', 3)
      rect(-4, y, blackWidth + 2, row - 3, active ? t.color : '#292c35', 2)
    } else {
      if (active) rect(0, y, keys, row, t.color)
      if (!black(pitch - 1)) divider(y + row - 1)
      if (pitch % 12 === 0)
        label(
          pitchName(pitch),
          keys - 24,
          y + row / 2 + 4,
          '#353740',
          '650 11px InterVariable, sans-serif',
        )
    }
  }
  c.restore()
  rect(0, 0, width, ruler, '#1b1d24')
  rect(0, ruler - 1, width, 1, '#383b46')
  const stride = bar * px < 48 ? Math.ceil(48 / (bar * px)) : 1
  for (let m = Math.floor(left / bar / stride) * stride; m * bar < at(width); m += stride) {
    const start = m * bar
    const divisions = stride > 1 ? 1 : Math.min(128, Math.max(1, Math.round(bar / step)))
    for (let s = 0; s < divisions; s++) {
      const x = Math.round(toX(start + (s * bar) / divisions))
      if (x < keys) continue
      const major = s === 0,
        beat = (s * project.numerator) % divisions === 0
      if (!beat && (bar / divisions) * px < 6) continue
      rect(x, ruler, 1, bottom - ruler, major ? '#494c58' : beat ? '#373a45' : '#2a2c35')
      if (vh && (beat || major)) rect(x, bottom + 30, 1, vh - 30, major ? '#383b46' : '#272931')
      if (major) {
        label(String(m + 1), x + 7, 21, '#c6cad6', '600 12px InterVariable, sans-serif')
        rect(x, 22, 1, 10, '#676b7b')
      } else if (beat) rect(x, 25, 1, 7, '#4a4d58')
      else rect(x, 29, 1, 3, '#3a3d49')
    }
  }
}
