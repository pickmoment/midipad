import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

export const steps = [4, 8, 12, 16, 24, 32, 64]
const defaults = {
  division: 16,
  snapping: true,
  root: 0,
  mode: 'major' as 'major' | 'minor',
  scale: false,
  ghost: true,
  velocity: true,
  loop: true,
  metro: false,
  master: 0.75,
}
type Preferences = typeof defaults

export function cleanPreferences(value: unknown): Preferences {
  const state = { ...defaults }
  if (!value || typeof value !== 'object') return state
  const data = value as Partial<Preferences>
  for (const key of ['snapping', 'scale', 'ghost', 'velocity', 'loop', 'metro'] as const) {
    if (typeof data[key] === 'boolean') state[key] = data[key]
  }
  if (data.mode === 'minor') state.mode = 'minor'
  if (data.root !== undefined && Number.isInteger(data.root) && data.root >= 0 && data.root < 12)
    state.root = data.root
  if (data.master !== undefined && data.master >= 0 && data.master <= 1 && Number.isFinite(data.master))
    state.master = data.master
  if (data.division && steps.includes(data.division)) state.division = data.division
  return state
}
export const useSettings = create<Preferences>()(
  persist(() => defaults, {
    name: 'midipad:settings-v1',
    storage: createJSONStorage(() => ({
      getItem: (key) => localStorage.getItem(key),
      setItem(key, value) {
        try {
          localStorage.setItem(key, value)
        } catch {
          /* Private browsing or full storage. Keep the settings in memory. */
        }
      },
      removeItem: (key) => localStorage.removeItem(key),
    })),
    merge: cleanPreferences,
  }),
)
export const setSettings = useSettings.setState
export const stepTicks = (ppq: number, division: number) => Math.max(1, (ppq * 4) / division)
