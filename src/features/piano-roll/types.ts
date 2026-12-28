import type { Tool } from '@/stores/editor'
import type { Track, Project, Note } from '@/core/model'
export type Point = { x: number; y: number }
export interface Props {
  offset: number
  setOffset: (offset: number) => void
  p: Project
  t: Track
  sel: Set<string>
  select: (ids: Set<string>) => void
  commit: (notes: Note[]) => void
  seek: (tick: number) => void
  tool: Tool
  zoom: number
  setZoom: (value: number) => void
  step: number
  snapping: boolean
  scale: boolean
  root: number
  mode: 'major' | 'minor'
  ghost: boolean
  velocity: boolean
  playing: boolean
  held: Set<number>
  inspect: (n: Note) => void
}
export const ruler = 32,
  white = '#dddfe6'
export const black = (n: number) => [1, 3, 6, 8, 10].includes(n % 12)
