import { useRef, useLayoutEffect, useEffectEvent, useMemo } from 'react'
import { useStore } from 'zustand'
import { clock } from '@/stores/playback'
import type { Note } from '@/core/model'
import { indexPitches } from '@/core/editor/activePitches'
import type { Viewport } from './useViewport'

const silent = new Set<number>()
export function usePlayhead(view: Viewport, notes: Note[], playing: boolean) {
  const head = useRef<HTMLDivElement>(null)

  const activeAt = useMemo(() => (playing ? indexPitches(notes) : () => silent), [playing, notes])
  const pressed = useStore(clock, activeAt)
  const onFrame = useEffectEvent((follow: boolean) => {
    const node = head.current
    if (!node) return
    const time = clock.getState()
    const x = view.toX(time)
    node.hidden = x < view.keys || x > view.width
    node.style.transform = 'translateX(' + x + 'px)'
    if (follow) view.follow(time)
  })
  useLayoutEffect(() => {
    onFrame(false)
  })
  useLayoutEffect(() => {
    let frame = 0
    const update = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          onFrame(true)
        })
    }
    const unsubscribe = clock.subscribe(update)
    return () => {
      unsubscribe()
      cancelAnimationFrame(frame)
    }
  }, [])
  return { head, pressed }
}
