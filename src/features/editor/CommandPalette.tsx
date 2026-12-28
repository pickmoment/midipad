import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { blank } from '@/core/project'
import { demo } from '@/core/demo'
import { toggleSections } from '@/features/sections/actions'
import { switchProject } from '@/features/project/session'
import { input, save } from '@/features/project/files'
import { actions } from '@/features/editor/tools'
import { command } from '@/features/editor/commands'
import { useEditor, setEditor, close } from '@/stores/editor'
import { showKeyboard, open } from '@/stores/playback'

export default function CommandPalette() {
  const keyboard = useEditor((s) => s.keyboard)
  const [query, search] = useState('')

  const commands: [string, () => void][] = [
    ['새 프로젝트', () => switchProject(blank())],
    ['예제 열기', () => switchProject(demo())],
    ['파일 열기', () => input.current?.click()],
    ['MIDI 저장', () => save()],
    ['내보내기', () => open('export')],
    [
      '곡 구성 · 섹션 편집기',
      () => {
        close()
        toggleSections()
      },
    ],
    ['빠른 입력', () => open('composer')],
    ['작곡 도우미 · 코드 추천과 자동 반주', () => open('arranger')],
    ['AI 작곡', () => open('ai')],
    ['오디오 → MIDI · MP3, 마이크 녹음', () => open('transcribe')],
    ['트랙 추가', () => open('add')],
    ['템포 및 박자', () => open('tempo')],
    ['MIDI 이벤트', () => open('events')],
    ['트랙 합치기', () => open('merge')],
    [
      '건반',
      () => {
        showKeyboard(!keyboard)
        close()
      },
    ],
    ...actions.map(
      ([a, s]) =>
        [
          s + ' · ' + a,
          () => {
            setEditor({ edit: a })
            open('edit')
          },
        ] as [string, () => void],
    ),
  ]
  const filtered = commands.filter(([s]) => s.toLowerCase().includes(query.toLowerCase()))
  return (
    <>
      <form
        className="line"
        onSubmit={(e) => {
          e.preventDefault()
          if (!command(query)) filtered[0]?.[1]()
        }}
      >
        <input
          autoFocus
          aria-label="명령 검색"
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder="검색 또는 bpm 120, transpose +2, repeat 4, velocity 90"
        />
      </form>
      <div className="menu">
        {filtered.map(([s, f]) => (
          <button key={s} onClick={f}>
            {s}
            <ChevronRight />
          </button>
        ))}
      </div>
    </>
  )
}
