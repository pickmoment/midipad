import { useLayoutEffect } from 'react'
import { clamp } from '@/core/model'
import { useActiveSection, useSections } from '@/features/sections/state'
import { ruler, type Props } from './types'
import { useViewport } from './useViewport'
import { useGestures } from './useGestures'
import { usePlayhead } from './usePlayhead'
import { useVisibleNotes } from './useVisibleNotes'
import { surface } from './renderer/canvas'
import { drawGrid } from './renderer/grid'
import { drawNotes } from './renderer/notes'
import { drawVelocity } from './renderer/velocity'
import styles from './PianoRoll.module.css'

export default function PianoRoll(props: Props) {
  const view = useViewport(props)
  const { width, height, canvas, keys, bottom, grid, left, length, px, panX } = view
  const { begin, move, end, locate, hitAt, notes, hover, box } = useGestures(props, view)
  const { head, pressed } = usePlayhead(view, props.t.notes, props.playing)
  const { visible, ghosts } = useVisibleNotes(props, view, notes)
  const { inspect, held } = props
  const section = useActiveSection()
  const focus = useSections((s) => s.focus)
  const { setOffset, setZoom, zoom } = props
  useLayoutEffect(() => {
    if (!focus || grid <= 0) return
    setOffset(focus.start)
    if (focus.fit) setZoom(clamp((grid * zoom) / ((focus.end - focus.start) * px), 0.035, 6))
    useSections.setState({ focus: undefined })
  }, [focus, grid, px, setOffset, setZoom, zoom])
  useLayoutEffect(() => {
    if (width <= 0 || height <= 0) return
    const target = surface(view)
    drawGrid(target, view, props, hover, held.size ? held : pressed)
    drawNotes(target, view, props, visible, ghosts, box)
    drawVelocity(target, view, props, visible)
    if (section) {
      const x1 = clamp(view.toX(section.start), keys, width)
      const x2 = clamp(view.toX(section.end), keys, width)
      target.rect(keys, 0, x1 - keys, height, '#090b1055')
      target.rect(x2, 0, width - x2, height, '#090b1055')
      target.rect(x1, ruler - 3, x2 - x1, 3, section.color)
    }
  })
  return (
    <div className={styles.roll}>
      <canvas
        ref={canvas}
        aria-label="피아노 롤"
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={(e) => {
          const { x, y } = locate(e)
          const n = hitAt(x, y)
          if (n && x >= keys && y > ruler && y < bottom) inspect(n)
        }}
      />
      <div ref={head} className={styles.head} />
      <input
        aria-label="시간축 이동"
        type="range"
        className={styles.timeline}
        style={{ left: keys, width: grid }}
        value={left}
        min={0}
        max={Math.ceil(Math.max(0, length - grid / px))}
        onChange={(e) => panX(+e.target.value)}
      />
    </div>
  )
}
