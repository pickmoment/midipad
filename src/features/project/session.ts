import { create } from 'zustand'
import { useEffect } from 'react'
import type { Project, Track } from '@/core/model'
import { endTick, patchTrack } from '@/core/project'
import { resetFileHandle } from '@/services/fileSystem'
import { loadRecent, saveCurrent, saveRecent } from '@/services/storage'
import { useProject, activeTrack, pushProject, travel } from '@/stores/project'
import { play, pause, stop, cursor, tick, usePlayback } from '@/stores/playback'
import { setEditor, notify } from '@/stores/editor'
import { activeSection, clearSection, useSections } from '@/features/sections/state'

export const useSession = create(() => ({ recent: [] as Project[], saved: '저장 중' }))
export function useAutosave() {
  useEffect(() => {
    const initial = useSession.getState().recent
    loadRecent().then((rows) => {
      if (rows && useSession.getState().recent === initial) useSession.setState({ recent: rows })
    })
  }, [])
  useEffect(() => {
    let revision = 0
    function persist(project: Project) {
      const current = ++revision
      document.title = project.name + ' — MidiPad'
      useSession.setState({ saved: '저장 중' })
      saveCurrent(project).then(
        () => {
          if (current === revision) useSession.setState({ saved: '기기에 저장됨' })
        },
        () => {
          if (current === revision) useSession.setState({ saved: '저장 실패 · 파일로 저장하세요' })
        },
      )
    }
    persist(useProject.getState().project)
    const unsubscribe = useProject.subscribe(({ project }, previous) => {
      if (project !== previous.project) persist(project)
    })
    return () => {
      revision++
      unsubscribe()
    }
  }, [])
}
export function commit(next: Project, live = false) {
  const state = useProject.getState()
  if (next === state.project) return
  useProject.setState(pushProject(state, next))
  const { playing, recording } = usePlayback.getState()
  if (playing && !live && !recording) play()
}
export function patch(changes: Partial<Track>, track = activeTrack(useProject.getState())) {
  commit(patchTrack(useProject.getState().project, track.id, changes))
}
export function history(redo = false) {
  const state = useProject.getState()
  const next = travel(state, redo)
  if (next === state) return
  if (!next.project.tracks.some((track) => state.project.tracks.some((t) => t.id === track.id)))
    resetFileHandle()
  pause()
  useProject.setState(next)
  const section = activeSection()
  if (!section) clearSection()
  else useSections.setState({ focus: { start: section.start, end: section.end, fit: false } })
  tick(
    section && (cursor() < section.start || cursor() >= section.end)
      ? section.start
      : Math.min(endTick(next.project), cursor()),
  )
}
export function switchProject(project: Project) {
  const previous = useProject.getState().project
  const recent = useSession.getState().recent
  const older = [
    previous,
    ...recent.filter((a) => a !== project && a.tracks[0].id !== previous.tracks[0].id),
  ].slice(0, 3)
  useSession.setState({ recent: older })
  saveRecent(older).catch(() => notify('최근 프로젝트를 저장할 공간이 부족합니다.'))
  useSections.setState(useSections.getInitialState())
  stop()
  resetFileHandle()
  useProject.setState((state) => ({
    ...pushProject(state, project),
    trackId: project.tracks[0].id,
    selection: new Set(),
  }))
  setEditor({ zoom: 1, dialog: null })
}
