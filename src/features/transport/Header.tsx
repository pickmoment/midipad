import {
  ChevronDown,
  SkipBack,
  Play,
  Pause,
  Square,
  Repeat2,
  Timer,
  FolderOpen,
  Download,
  Undo2,
  Redo2,
  Settings2,
  FilePlus2,
} from 'lucide-react'
import { blank } from '@/core/project'
import { Btn } from '@/shared/controls'
import { history, switchProject } from '@/features/project/session'
import { input } from '@/features/project/files'
import { useActiveSection, useSections } from '@/features/sections/state'
import { toggleSectionLoop } from '@/features/sections/actions'

import { useSettings, setSettings } from '@/stores/settings'
import { useProject } from '@/stores/project'
import { usePlayback, stop, play, pause, open, cursor } from '@/stores/playback'

export default function Header() {
  const p = useProject((s) => s.project)
  const meter = p.numerator + '/' + p.denominator
  const playing = usePlayback((s) => s.playing)
  const recording = usePlayback((s) => s.recording)
  const loop = useSettings((s) => s.loop)
  const section = useActiveSection()
  const sectionLoop = useSections((s) => s.loop)
  const metro = useSettings((s) => s.metro)
  const canUndo = useProject((s) => s.past.length > 0)
  const canRedo = useProject((s) => s.future.length > 0)

  return (
    <header>
      <div className="identity">
        <button className="brand" title="프로젝트 메뉴" onClick={() => open('file')}>
          <img src={import.meta.env.BASE_URL + 'icon.svg'} alt="" />
          MidiPad
        </button>
        <i />
        <button className="project" title="프로젝트 메뉴" onClick={() => open('file')}>
          <b>{p.name}</b>
          <ChevronDown size={15} />
        </button>
      </div>
      <div className="transport">
        <Btn icon={SkipBack} label={section ? '구간 처음으로 (Home)' : '처음으로 (Home)'} click={stop} />
        <Btn
          icon={playing ? Pause : Play}
          label={playing ? '일시 정지 (Space)' : '재생 (Space)'}
          cls="play"
          click={() => (playing ? pause() : play())}
        />
        <Btn icon={Square} cls="stop" label="정지" click={stop} />
        <button
          className={'btn record' + (recording ? ' active' : '')}
          title="녹음 (R)"
          aria-label="녹음 (R)"
          onClick={() => (recording ? pause() : play(cursor(), true))}
        >
          <span />
        </button>
        <Btn
          icon={Repeat2}
          label={section ? '선택 구간 반복 재생' : '반복 재생'}
          on={section ? sectionLoop : loop}
          click={() => {
            if (section) return toggleSectionLoop()
            setSettings({ loop: !loop })
            if (playing && !recording) play()
          }}
        />
        <i />
        <button className="tempo" onClick={() => open('tempo')} title="템포 및 박자">
          <b>{p.bpm}</b>
          <small>BPM</small>
          <i />
          <b>{meter}</b>
        </button>
        <Btn
          icon={Timer}
          label="메트로놈"
          on={metro}
          click={() => {
            setSettings({ metro: !metro })
            if (playing) play(cursor(), recording)
          }}
        />
      </div>
      <div className="files">
        <Btn icon={Undo2} label="실행 취소 (Ctrl Z)" disabled={!canUndo} click={() => history()} />
        <Btn
          icon={Redo2}
          label="다시 실행 (Ctrl Shift Z)"
          disabled={!canRedo}
          click={() => history(true)}
        />
        <i />
        <Btn icon={FilePlus2} label="새 프로젝트" cls="newFile" click={() => switchProject(blank())} />
        <Btn icon={FolderOpen} label="열기 (Ctrl O)" cls="openFile" click={() => input.current?.click()}>
          <span>열기</span>
        </Btn>
        <Btn icon={Download} label="내보내기" cls="export" click={() => open('export')}>
          <span>내보내기</span>
        </Btn>
        <Btn icon={Settings2} label="환경 설정" click={() => open('settings')} />
      </div>
    </header>
  )
}
