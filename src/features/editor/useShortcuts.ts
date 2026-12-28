import { useEffect } from 'react'
import { transform } from '@/core/project'
import { activeSection, sectionNotes, useSections } from '@/features/sections/state'
import { chooseSection } from '@/features/sections/actions'
import { useEditor, setTool } from '@/stores/editor'
import { useProject, select, activeTrack } from '@/stores/project'
import { useSettings, stepTicks } from '@/stores/settings'
import { open, pause, play, stop, usePlayback, showKeyboard } from '@/stores/playback'
import { input, save } from '../project/files'
import { history, commit } from '../project/session'
import { apply, copySelection, paste, duplicate, remove } from './commands'
import { toolList } from './tools'

export function useShortcuts() {
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const { dialog, keyboard } = useEditor.getState()
      if (e.defaultPrevented || dialog || e.isComposing || document.querySelector('dialog[open]')) return
      const state = useProject.getState(),
        p = state.project,
        t = activeTrack(state),
        sel = state.selection
      const { playing, recording } = usePlayback.getState()
      const step = stepTicks(p.ppq, useSettings.getState().division)
      const ctrl = e.ctrlKey || e.metaKey,
        k = e.code
      if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return
      if (ctrl) {
        switch (k) {
          case 'KeyZ':
            history(e.shiftKey)
            break
          case 'KeyY':
            history(true)
            break
          case 'KeyS':
            save(e.shiftKey)
            break
          case 'KeyO':
            input.current?.click()
            break
          case 'KeyK':
            open('commands')
            break
          case 'KeyA': {
            const section = activeSection()
            select(
              new Set(
                (e.shiftKey ? p.tracks : [t]).flatMap((t) =>
                  sectionNotes(t.notes, section).map((n) => n.id),
                ),
              ),
            )
            break
          }
          case 'KeyX':
          case 'KeyC':
            copySelection(k === 'KeyX')
            break
          case 'KeyV':
            paste()
            break
          case 'KeyD':
            duplicate()
            break
          default:
            return
        }
      } else if (
        (k === 'PageUp' || k === 'PageDown') &&
        p.sections?.length &&
        useSections.getState().expanded
      ) {
        const section = activeSection()
        const next = k === 'PageDown'
        const index = section
          ? p.sections.indexOf(section) + (next ? 1 : -1)
          : next
            ? 0
            : p.sections.length - 1
        if (p.sections[index]) chooseSection(p.sections[index].id)
      } else if (k === 'Space') {
        if (playing) pause()
        else play()
      } else if (k === 'Home') stop()
      else if (k === 'Escape') {
        select(new Set())
        setTool('draw')
      } else if (k === 'Delete' || k === 'Backspace') remove()
      else if (k === 'KeyQ') apply('quantize')
      else if (k === 'KeyT') open('composer')
      else if (k === 'KeyR') {
        if (recording) pause()
        else play(undefined, true)
      } else if (k === 'KeyK') showKeyboard(!keyboard)
      else if (k === 'Slash') open('help')
      else if (/^Digit[1-5]$/.test(k)) setTool(toolList[+k.slice(-1) - 1][0])
      else if (sel.size && k.startsWith('Arrow')) {
        const delta = k === 'ArrowLeft' || k === 'ArrowDown' ? -1 : 1
        if (k === 'ArrowUp' || k === 'ArrowDown') apply('transpose', delta * (e.shiftKey ? 12 : 1))
        else commit(transform(p, sel, (n) => ({ ...n, start: n.start + delta * step })))
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
}
