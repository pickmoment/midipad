import type { Project } from '@/core/model'
import { commit } from '@/features/project/session'
import { endTick } from '@/core/project'
import { notify, reportError } from '@/stores/editor'
import { cursor, pause, play, tick, usePlayback } from '@/stores/playback'
import { select, useProject } from '@/stores/project'
import { activeSection, clearSection, useSections } from './state'

export function chooseSection(id?: string, fit = false) {
  const { playing, recording } = usePlayback.getState()
  if (recording) return notify('녹음을 마친 뒤 구간을 변경하세요.')
  const item = useProject.getState().project.sections?.find((s) => s.id === id)
  if (item) {
    const { start, end } = item
    useSections.setState({ activeId: item.id, focus: { start, end, fit } })
    select(new Set())
    tick(start)
  } else clearSection()
  if (playing) play()
}

export function toggleSections() {
  const { expanded, activeId } = useSections.getState()
  if (expanded && activeId) {
    chooseSection()
    if (useSections.getState().activeId) return
  }
  useSections.setState({ expanded: !expanded })
}

export function toggleSectionLoop() {
  if (!activeSection()) return
  useSections.setState((s) => ({ loop: !s.loop }))
  const { playing, recording } = usePlayback.getState()
  if (playing && !recording) play()
}

export function editSections(
  update: (p: Project) => Project,
  next?: string | null | ((p: Project) => string | undefined),
) {
  try {
    if (usePlayback.getState().recording) throw Error('녹음을 마친 뒤 곡 구성을 편집하세요.')
    const { project } = useProject.getState()
    const result = update(project)
    if (result === project) return true
    const id =
      typeof next === 'function'
        ? next(result)
        : next === undefined
          ? useSections.getState().activeId
          : next
    pause()
    commit(result)
    select(new Set())
    chooseSection(id ?? undefined)
    if (!activeSection() && cursor() > endTick(result)) tick(0)
    return true
  } catch (error) {
    reportError(error)
    return false
  }
}
