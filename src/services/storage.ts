import { get, set } from 'idb-keyval'
import type { Project } from '@/core/model'

const PROJECT_KEY = 'midipad:project-v1'
const RECENT_KEY = 'midipad:recent'
export const loadCurrent = () => get<Project>(PROJECT_KEY).catch(() => undefined)
export const loadRecent = () => get<Project[]>(RECENT_KEY).catch(() => undefined)
export const saveCurrent = (project: Project) => set(PROJECT_KEY, project)
export const saveRecent = (projects: Project[]) => set(RECENT_KEY, projects)
