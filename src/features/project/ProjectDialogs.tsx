import {
  Scissors,
  AudioLines,
  FolderOpen,
  Keyboard as KeysIcon,
  Settings2,
  Save,
  FilePlus2,
  BookOpen,
  FileMusic,
  FileJson,
  FileText,
  ListMusic,
  Mic,
} from 'lucide-react'
import { blank } from '@/core/project'
import { demo } from '@/core/demo'
import { useActiveSection } from '@/features/sections/state'
import { commit, switchProject, useSession } from '@/features/project/session'
import { input, output, save } from '@/features/project/files'
import { useEditor, close } from '@/stores/editor'
import { useProject, activeTrack } from '@/stores/project'
import { open } from '@/stores/playback'

export default function ProjectDialogs() {
  const p = useProject((s) => s.project)
  const section = useActiveSection()
  const dialog = useEditor((s) => s.dialog)
  const recent = useSession((s) => s.recent)
  const busy = useEditor((s) => s.busy)
  const sel = useProject((s) => s.selection)
  const t = useProject(activeTrack)
  const hasSelection = dialog === 'export' && sel.size > 0 && t.notes.some((n) => sel.has(n.id))

  return (
    <>
      {dialog === 'file' && (
        <>
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault()
              const name = String(new FormData(e.currentTarget).get('name')).trim()
              if (name) commit({ ...p, name })
              close()
            }}
          >
            <input
              aria-label="프로젝트 이름"
              name="name"
              required
              maxLength={100}
              defaultValue={p.name}
            />
            <button className="primary">이름 변경</button>
          </form>
          <div className="menu">
            <button onClick={() => switchProject(blank())}>
              <FilePlus2 />새 프로젝트
            </button>
            <button onClick={() => input.current?.click()}>
              <FolderOpen />
              파일 열기<kbd>Ctrl O</kbd>
            </button>
            <button onClick={() => open('arranger')}>
              <ListMusic />
              작곡 도우미
            </button>
            <button onClick={() => open('transcribe')}>
              <Mic />
              오디오 → MIDI
            </button>
            <button onClick={() => save()}>
              <Save />
              MIDI 저장<kbd>Ctrl S</kbd>
            </button>
            <button onClick={() => save(true)}>
              <FileMusic />
              다른 이름으로 저장<kbd>Ctrl Shift S</kbd>
            </button>
            <button onClick={() => switchProject(demo())}>
              <BookOpen />
              예제 열기 · Midnight Sketch
            </button>
            <button onClick={() => open('settings')}>
              <Settings2 />
              환경 설정
            </button>
            <button onClick={() => open('help')}>
              <KeysIcon />
              사용법과 단축키
            </button>
          </div>
          {recent.length > 0 && (
            <>
              <p>최근 프로젝트</p>
              <div className="menu">
                {recent.map((song, i) => (
                  <button key={i} onClick={() => switchProject(song)}>
                    <FileMusic />
                    {song.name.slice(0, 32)}
                    <kbd>{song.tracks.length} tracks</kbd>
                  </button>
                ))}
              </div>
            </>
          )}
          <p>
            현재 작업과 최근 프로젝트 세 개를 이 브라우저에 저장합니다. 보관할 작업은 파일로 내보내세요.
          </p>
        </>
      )}
      {dialog === 'export' && (
        <div className="menu">
          <button disabled={busy} onClick={() => output('mid')}>
            <FileMusic />
            표준 MIDI 파일<kbd>.mid</kbd>
          </button>
          <button disabled={busy || !hasSelection} onClick={() => output('selection')}>
            <Scissors />
            현재 트랙의 선택 노트만<kbd>.mid</kbd>
          </button>
          <button disabled={busy} onClick={() => output('midipad')}>
            <FileJson />
            MidiPad 프로젝트<kbd>.midipad</kbd>
          </button>
          <button disabled={busy} onClick={() => output('txt')}>
            <FileText />
            멀티트랙 텍스트<kbd>.txt</kbd>
          </button>
          <button disabled={busy} onClick={() => output('wav')}>
            <AudioLines />
            {busy ? '오디오 만드는 중…' : '오디오 파일 · 최대 10분'}
            <kbd>.wav</kbd>
          </button>
          {section && (
            <>
              <p style={{ color: section.color, overflowWrap: 'anywhere' }}>
                {section.name} 구간만 내보내기
              </p>
              <button disabled={busy} onClick={() => output('mid', section.id)}>
                <FileMusic />
                선택 구간 MIDI<kbd>.mid</kbd>
              </button>
              <button disabled={busy} onClick={() => output('wav', section.id)}>
                <AudioLines />
                선택 구간 오디오<kbd>.wav</kbd>
              </button>
              <button disabled={busy} onClick={() => output('txt', section.id)}>
                <FileText />
                선택 구간 멀티트랙 텍스트<kbd>.txt</kbd>
              </button>
            </>
          )}
          <p>
            표준 MIDI에는 모든 트랙이 포함됩니다. 트랙 볼륨과 음소거, 솔로 설정은 프로젝트와 WAV에
            반영됩니다.
          </p>
        </div>
      )}
    </>
  )
}
