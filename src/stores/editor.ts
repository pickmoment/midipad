import { create } from 'zustand'
import type { EditAction } from '@/core/editor/edits'
import type { Note } from '@/core/model'
export type Tool = 'draw' | 'select' | 'erase' | 'split' | 'pan'
export const titles = {
  file: '프로젝트',
  export: '내보내기',
  sectionMix: '구간 믹서',
  composer: '빠른 입력',
  arranger: '작곡 도우미',
  ai: 'AI 작곡',
  transcribe: '오디오 → MIDI',
  settings: '환경 설정',
  help: '사용법과 단축키',
  add: '트랙 추가',
  track: '트랙 설정',
  tempo: '템포 및 박자',
  edit: '노트 편집',
  note: '노트 속성',
  scale: '스케일',
  commands: '명령 검색',
  grid: '그리드',
  more: '추가 도구',
  events: 'MIDI 이벤트',
  merge: '트랙 합치기',
}
export type Dialog = keyof typeof titles

export const useEditor = create(() => ({
  tool: 'draw' as Tool,
  zoom: 1,
  keyboard: false,
  panel: !matchMedia('(max-width: 820px)').matches,
  dialog: null as Dialog | null,
  audioFile: undefined as Blob | undefined,
  edit: 'quantize' as EditAction,
  note: undefined as Note | undefined,
  message: '',
  busy: false,
  liveKeys: new Set<number>(),
}))
export const setEditor = useEditor.setState
export const close = () => setEditor({ dialog: null, audioFile: undefined })
export const setZoom = (zoom: number) => setEditor({ zoom })
export const setTool = (tool: Tool) => setEditor({ tool })
export const setHeld = (liveKeys: Set<number>) => setEditor({ liveKeys })
let timer: number
export function notify(message: string) {
  setEditor({ message })
  clearTimeout(timer)
  timer = window.setTimeout(() => setEditor({ message: '' }), 2700)
}
export function reportError(e: unknown) {
  if (e instanceof Error && e.name === 'AbortError') return
  notify(e instanceof Error ? e.message : '작업을 완료하지 못했습니다.')
}
