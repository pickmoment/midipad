import { get, set } from 'idb-keyval'
import type { Project } from '@/core/model'
import { checkedSections } from '@/core/sections'

const PROJECT_KEY = 'midipad:project-v1'
const RECENT_KEY = 'midipad:recent'
function restore(p: Project) {
  if (p.sections === undefined) return p
  try {
    return { ...p, sections: checkedSections(p, p.sections) }
  } catch {
    // An unreadable optional arrangement must not prevent recovering the music.
    return { ...p, sections: undefined }
  }
}
export const loadCurrent = () =>
  get<Project>(PROJECT_KEY)
    .then((p) => p && restore(p))
    .catch(() => undefined)
export const loadRecent = () =>
  get<Project[]>(RECENT_KEY)
    .then((rows) => rows?.map(restore))
    .catch(() => undefined)
export const saveCurrent = (project: Project) => set(PROJECT_KEY, project)
export const saveRecent = (projects: Project[]) => set(RECENT_KEY, projects)
