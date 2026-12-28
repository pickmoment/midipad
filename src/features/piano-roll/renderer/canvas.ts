import type { Viewport } from '../useViewport'
export function surface(view: Viewport) {
  const { canvas, width, height } = view
  const el = canvas.current!,
    d = window.devicePixelRatio || 1
  if (el.width !== Math.round(width * d) || el.height !== Math.round(height * d)) {
    el.width = Math.round(width * d)
    el.height = Math.round(height * d)
  }
  const c = el.getContext('2d')!
  c.setTransform(d, 0, 0, d, 0, 0)
  function rect(x: number, y: number, w: number, h: number, color: string, r = 0) {
    c.fillStyle = color
    if (r) {
      c.beginPath()
      c.roundRect(x, y, w, h, r)
      c.fill()
    } else c.fillRect(x, y, w, h)
  }
  function label(
    s: string,
    x: number,
    y: number,
    color = '#a1a5b3',
    font = '500 11px InterVariable, sans-serif',
  ) {
    c.fillStyle = color
    c.font = font
    c.fillText(s, x, y)
  }
  return { c, d, rect, label }
}
export type Surface = ReturnType<typeof surface>
