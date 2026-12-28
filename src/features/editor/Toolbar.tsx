import {
  ChevronDown,
  PanelsTopLeft,
  Magnet,
  Music2,
  AudioLines,
  ListMusic,
  Mic,
  SlidersHorizontal,
  PanelLeft,
  Ellipsis,
  WandSparkles,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { clamp } from '@/core/model'
import { useSections } from '@/features/sections/state'
import { toggleSections } from '@/features/sections/actions'
import { Btn } from '@/shared/controls'
import { toolList } from '@/features/editor/tools'
import { useEditor, setEditor, setZoom, setTool } from '@/stores/editor'
import { useSettings, setSettings } from '@/stores/settings'
import { open } from '@/stores/playback'
import { letters as roots } from '@/core/music/scales'

export default function Toolbar() {
  const panel = useEditor((s) => s.panel)
  const expanded = useSections((s) => s.expanded)
  const tool = useEditor((s) => s.tool)
  const division = useSettings((s) => s.division)
  const snapping = useSettings((s) => s.snapping)
  const root = useSettings((s) => s.root)
  const mode = useSettings((s) => s.mode)
  const scale = useSettings((s) => s.scale)
  const zoom = useEditor((s) => s.zoom)
  const gridText = division === 12 ? '1/8T' : division === 24 ? '1/16T' : '1/' + division
  return (
    <nav className="toolbar">
      <Btn
        icon={PanelLeft}
        label="트랙 목록"
        cls="togglePanel"
        click={() => setEditor({ panel: !panel })}
      />
      <i />
      <div className="tools">
        {toolList.map(([name, label, Icon]) => (
          <Btn key={name} icon={Icon} label={label} on={tool === name} click={() => setTool(name)} />
        ))}
      </div>
      <i />
      <div className="snap">
        <Btn
          icon={Magnet}
          label="그리드에 맞추기"
          on={snapping}
          click={() => setSettings({ snapping: !snapping })}
        />
        <button onClick={() => open('grid')} title="그리드">
          {gridText}
          <ChevronDown size={13} />
        </button>
      </div>
      <button
        className={'scaleBtn' + (scale ? ' lit' : '')}
        title="스케일"
        onClick={() => open('scale')}
      >
        <Music2 size={16} />
        {roots[root]} {mode === 'major' ? 'Major' : 'Minor'}
        <ChevronDown size={13} />
      </button>
      <i />
      <Btn icon={SlidersHorizontal} cls="editButton" label="노트 편집" click={() => open('edit')}>
        <span>편집</span>
      </Btn>
      <Btn icon={AudioLines} cls="eventButton" label="MIDI 이벤트" click={() => open('events')} />
      <Btn
        icon={PanelsTopLeft}
        cls="sectionsButton"
        label="곡 구성"
        on={expanded}
        click={toggleSections}
      >
        <span>곡 구성</span>
      </Btn>
      <Btn icon={WandSparkles} label="빠른 입력 (T)" cls="quick" click={() => open('composer')}>
        <span>빠른 입력</span>
      </Btn>
      <Btn icon={ListMusic} cls="arrange" label="작곡 도우미" click={() => open('arranger')}>
        <span>작곡 도우미</span>
      </Btn>
      <Btn icon={Sparkles} cls="aiCompose" label="AI 작곡" click={() => open('ai')}>
        <span>AI 작곡</span>
      </Btn>
      <Btn icon={Mic} cls="transcribe" label="오디오 → MIDI" click={() => open('transcribe')}>
        <span>오디오 → MIDI</span>
      </Btn>
      <Btn icon={Ellipsis} cls="more" label="추가 도구" click={() => open('more')} />
      <div className="zoom">
        <Btn
          icon={ZoomOut}
          label="축소"
          click={() => setZoom(clamp(zoom / 1.25, Math.min(zoom, 0.35), 6))}
        />
        <button title="배율 초기화" onClick={() => setZoom(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <Btn icon={ZoomIn} label="확대" click={() => setZoom(Math.min(zoom * 1.25, 6))} />
      </div>
    </nav>
  )
}
