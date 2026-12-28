import { create } from 'zustand'
import { blank } from '@/core/project'
import type { Project } from '@/core/model'

const HISTORY_LIMIT = 80
export function initialProject(project: Project) {
  return {
    project,
    trackId: project.tracks[0].id,
    selection: new Set<string>(),
    past: [] as Project[],
    future: [] as Project[],
  }
}
type State = ReturnType<typeof initialProject>
export const useProject = create<State>(() => initialProject(blank()))
export const activeTrack = ({ project, trackId }: State) =>
  project.tracks.find((t) => t.id === trackId) ?? project.tracks[0]
export function select(next: Set<string> | ((previous: Set<string>) => Set<string>)) {
  useProject.setState(({ selection }) => ({
    selection: typeof next === 'function' ? next(selection) : next,
  }))
}
export function pushProject(state: State, next: Project): State {
  if (next === state.project) return state
  return {
    ...state,
    project: next,
    past: [...state.past.slice(1 - HISTORY_LIMIT), state.project],
    future: [],
  }
}
export function travel(state: State, redo: boolean): State {
  const { past, future, project } = state
  const next = (redo ? future : past).at(-1)
  if (!next) return state
  return {
    ...state,
    project: next,
    selection: new Set(),
    past: redo ? [...past, project] : past.slice(0, -1),
    future: redo ? future.slice(0, -1) : [...future, project],
  }
}
