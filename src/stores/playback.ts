import { create, createStore } from 'zustand'
import { audio } from '@/core/audio/player'
import { endTick } from '@/core/project'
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
  tick(0)
}
export function play(from = cursor(), rec = false) {
  const { project } = useProject.getState()
  const { loop, metro } = useSettings.getState()
  const finish = endTick(project)
  if (rec) setEditor({ keyboard: true })
  else if (from >= finish - 1) from = 0
  usePlayback.setState({ playing: true, recording: rec })
  try {
    audio.play(project, from, rec ? Infinity : finish, !rec && loop, metro, tick, stop)
  } catch (e) {
    pause()
    reportError(e)
  }
}
export function seek(value: number) {
  const { playing, recording } = usePlayback.getState()
  if (!playing) tick(value)
  else if (!recording) play(value)
}
export function open(dialog: Dialog, audioFile?: File) {
  if (
    dialog === 'composer' ||
    dialog === 'arranger' ||
    dialog === 'ai' ||
    dialog === 'transcribe' ||
    dialog === 'events' ||
    usePlayback.getState().recording
  )
    pause()
  setEditor({ dialog, audioFile })
}
export function showKeyboard(keyboard: boolean) {
  if (!keyboard && usePlayback.getState().recording) pause()
  setEditor({ keyboard, liveKeys: new Set() })
}
