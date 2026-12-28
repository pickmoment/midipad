import { Pencil, MousePointer2, Eraser, Scissors, Hand, type LucideIcon } from 'lucide-react'
import type { Tool } from '@/stores/editor'
import type { EditAction } from '@/core/editor/edits'
export const toolList: [Tool, string, LucideIcon][] = [
  ['draw', '그리기 (1)', Pencil],
  ['select', '선택 (2)', MousePointer2],
  ['erase', '지우개 (3)', Eraser],
  ['split', '나누기 (4)', Scissors],
  ['pan', '화면 이동 (5)', Hand],
]
export const actions: [EditAction, string, number?, number?, number?][] = [
  ['quantize', '박자 정렬'],
  ['humanize', '자연스럽게'],
  ['legato', '레가토'],
  ['dedupe', '중복 제거'],
  ['overlap', '겹침 정리'],
  ['reverse', '시간 반전'],
  ['transpose', '이조 (반음)', 2, -127, 127],
  ['length', '길이 (틱)', 120, 1, 100000],
  ['velocity', '세기', 100, 1, 127],
  ['repeat', '추가 반복', 1, 1, 32],
  ['stretch', '길이 배율', 2, 0.1, 16],
]
export const shortcuts = [
  ['재생 / 일시 정지', 'Space'],
  ['처음으로', 'Home'],
  ['곡 구성에서 이전 / 다음 구간', 'PgUp / PgDn'],
  ['파일 열기 / 저장', 'Ctrl O / S'],
  ['실행 취소 / 다시 실행', 'Ctrl Z / Shift Z'],
  ['도구 바꾸기', '1 – 5'],
  ['트랙 전체 선택 / 모든 트랙 선택', 'Ctrl A / Ctrl Shift A'],
  ['복사 / 잘라내기 / 붙여넣기', 'Ctrl C / X / V'],
  ['복제 / 삭제', 'Ctrl D / Del'],
  ['한 칸 이동', '← →'],
  ['반음 / 옥타브 이동', '↑ ↓ / Shift ↑ ↓'],
  ['박자 정렬', 'Q'],
  ['빠른 입력 / 명령 검색', 'T / Ctrl K'],
  ['노트 길이 조절', '양 끝 드래그'],
  ['영역 선택 / 복제', 'Shift / Alt + 드래그'],
  ['음 세기 / 확대', 'Alt / Ctrl + 휠'],
  ['스크롤 / 확대', '두 손가락 이동 / 핀치'],
  ['노트 속성 / 삭제', '더블클릭 / 우클릭'],
]
