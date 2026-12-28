import {
  Hand,
  PanelsTopLeft,
  Mic,
  Music2,
  AudioLines,
  ListMusic,
  SlidersHorizontal,
  BookOpen,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { clamp } from '@/core/model'
import { toggleSections } from '@/features/sections/actions'
import { Level } from '@/shared/controls'
import { shortcuts } from '@/features/editor/tools'
import { TrackIcon } from '@/features/tracks/icon'
import AudioModel from '@/features/transcription/AudioModel'
import { useEditor, close, setZoom, setTool } from '@/stores/editor'
import { useSettings, setSettings } from '@/stores/settings'
import { useProject, activeTrack } from '@/stores/project'
import { open } from '@/stores/playback'
import { letters as roots } from '@/core/music/scales'

export default function SettingsDialogs() {
  const dialog = useEditor((s) => s.dialog)
  const t = useProject(activeTrack)

  const root = useSettings((s) => s.root)
  const mode = useSettings((s) => s.mode)
  const zoom = useEditor((s) => s.zoom)
  const master = useSettings((s) => s.master)
  const ghost = useSettings((s) => s.ghost)
  const velocity = useSettings((s) => s.velocity)
  const snapping = useSettings((s) => s.snapping)
  const scale = useSettings((s) => s.scale)

  return (
    <>
      {dialog === 'more' && (
        <div className="menu">
          <button
            onClick={() => {
              close()
              toggleSections()
            }}
          >
            <PanelsTopLeft />곡 구성 · 섹션 편집기
          </button>
          <button onClick={() => open('arranger')}>
            <ListMusic />
            작곡 도우미
          </button>
          <button onClick={() => open('transcribe')}>
            <Mic />
            오디오 → MIDI
          </button>
          <button onClick={() => open('scale')}>
            <Music2 />
            스케일 · {roots[root]} {mode}
          </button>
          <button onClick={() => open('edit')}>
            <SlidersHorizontal />
            노트 편집
          </button>
          <button onClick={() => open('track')}>
            <TrackIcon track={t} />
            트랙 설정
          </button>
          <button onClick={() => open('events')}>
            <AudioLines />
            MIDI 이벤트
          </button>
          <button
            onClick={() => {
              setTool('pan')
              close()
            }}
          >
            <Hand />
            화면 이동
          </button>
          <button
            onClick={() => {
              setZoom(Math.min(zoom * 1.25, 6))
              close()
            }}
          >
            <ZoomIn />
            확대
          </button>
          <button
            onClick={() => {
              setZoom(clamp(zoom / 1.25, Math.min(zoom, 0.35), 6))
              close()
            }}
          >
            <ZoomOut />
            축소
          </button>
          <Level label="전체 볼륨" value={master} change={(master) => setSettings({ master })} />
        </div>
      )}
      {dialog === 'settings' && (
        <div className="menu">
          {(
            [
              ['다른 트랙 노트 표시', ghost, (value: boolean) => setSettings({ ghost: value })],
              ['벨로시티 편집기 표시', velocity, (value: boolean) => setSettings({ velocity: value })],
              ['그리드에 맞추기', snapping, (value: boolean) => setSettings({ snapping: value })],
              ['스케일에 맞추기', scale, (value: boolean) => setSettings({ scale: value })],
            ] as const
          ).map(([s, v, f]) => (
            <button key={s} onClick={() => f(!v)}>
              {s}
              <span className={'switch ' + (v ? 'lit' : '')}>{v ? '켬' : '끔'}</span>
            </button>
          ))}
          <AudioModel />
          <button onClick={() => open('help')}>
            <BookOpen />
            도움말과 단축키
          </button>
          <p>
            설치하려면 브라우저 메뉴에서 앱 설치 또는 홈 화면에 추가를 선택하세요. 오프라인 준비가 끝나면
            인터넷 없이도 편집할 수 있습니다.
          </p>
          <p>MidiPad 1.0 · 파일은 이 기기에서 처리됩니다.</p>
        </div>
      )}
      {dialog === 'help' && (
        <>
          {shortcuts.map(([s, k]) => (
            <div className="shortcut" key={s}>
              {s}
              <kbd>{k}</kbd>
            </div>
          ))}
          <p>
            빈 칸을 클릭하거나 드래그해 음을 그립니다. 위쪽 눈금자를 눌러 재생 위치를 바꾸고 아래의 점을
            드래그해 세기를 조절하세요.
          </p>
          <p>
            곡 구성은 필요할 때만 여세요. 구간을 누르면 그 안에서 재생하고 두 번 누르면 화면에 맞춥니다.
            전체 곡을 누르거나 패널을 닫으면 구간 선택이 풀립니다.
          </p>
        </>
      )}
    </>
  )
}
