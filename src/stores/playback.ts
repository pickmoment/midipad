import { create, createStore } from 'zustand'
import { audio } from '@/core/audio/player'
import { endTick } from '@/core/project'
import { activeSection, clearSection, useSections } from '@/features/sections/state'
import { useProject } from './project'
import { useSettings } from './settings'
import { setEditor, reportError, type Dialog } from './editor'

export const usePlayback = create(() => ({ playing: false, recording: false }))
// Only the playhead, time display and pressed keys subscribe to the audio clock.
export const clock = createStore<number>(() => 0)
export const cursor = clock.getState
export const tick = (value: number) => clock.setState(value)
export function pause() {
  audio.stop()
  usePlayback.setState({ playing: false, recording: false })
}
export function stop() {
  pause()
  const section = activeSection()
  if (section) useSections.setState({ focus: { start: section.start, end: section.end, fit: false } })
  tick(section?.start ?? 0)
}
export function play(from = cursor(), rec = false) {
  const { project } = useProject.getState()
  const { loop, metro } = useSettings.getState()
  const section = activeSection()
  const finish = section?.end ?? (rec ? Infinity : endTick(project))
  if (section && (from < section.start || from >= finish - 1)) from = section.start
  if (rec) setEditor({ keyboard: true })
  else if (!section && from >= finish - 1) from = 0
  usePlayback.setState({ playing: true, recording: rec })
  try {
    const repeat = !rec && (section ? useSections.getState().loop : loop)
    audio.play(project, from, finish, repeat, metro, tick, rec ? pause : stop, section?.start)
  } catch (e) {
    pause()
    reportError(e)
  }
}
export function seek(value: number) {
  const { playing, recording } = usePlayback.getState()
  if (recording) return
  const section = activeSection()
  if (section && (value < section.start || value >= section.end)) clearSection()
  if (!playing) tick(value)
  else play(value)
}
export function open(dialog: Dialog, audioFile?: File) {
  if (
    dialog === 'composer' ||
    dialog === 'arranger' ||
    dialog === 'ai' ||
    dialog === 'transcribe' ||
    dialog === 'events' ||
    dialog === 'sectionMix' ||
    usePlayback.getState().recording
  )
    pause()
  setEditor({ dialog, audioFile })
}
export function showKeyboard(keyboard: boolean) {
  if (!keyboard && usePlayback.getState().recording) pause()
  setEditor({ keyboard, liveKeys: new Set() })
}
