import { create } from 'zustand'
import type { Note, Section } from '@/core/model'
import { useProject } from '@/stores/project'

// A section is saved with the song. Focus and looping belong to this editing session.
export const useSections = create(() => ({
  expanded: false,
  activeId: undefined as string | undefined,
  loop: false,
  focus: undefined as { start: number; end: number; fit: boolean } | undefined,
}))

export function useActiveSection() {
  const id = useSections((s) => s.activeId)
  return useProject((s) => s.project.sections?.find((item) => item.id === id))
}

export function activeSection() {
  const { activeId } = useSections.getState()
  return useProject.getState().project.sections?.find((item) => item.id === activeId)
}

export function clearSection() {
  useSections.setState({ activeId: undefined, loop: false, focus: undefined })
}

export function sectionNotes(notes: Note[], section?: Section) {
  return section ? notes.filter((n) => n.start >= section.start && n.start < section.end) : notes
}
