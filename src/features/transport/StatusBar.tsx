import {
  Music2,
  CloudCheck,
  HardDrive,
  Keyboard as KeysIcon,
  BarChart3,
  Command,
  KeyboardMusic,
  RefreshCw,
} from 'lucide-react'
import { Btn, Level } from '@/shared/controls'
import { useSession } from '@/features/project/session'
import { useEditor } from '@/stores/editor'
import { useSettings, setSettings } from '@/stores/settings'
import { useProject } from '@/stores/project'
import { showKeyboard, open } from '@/stores/playback'
import { useUpdate } from '@/services/useUpdate'
import TimeDisplay from './TimeDisplay'
export default function StatusBar() {
  const keyboard = useEditor((s) => s.keyboard)
  const velocity = useSettings((s) => s.velocity)
  const sel = useProject((s) => s.selection)
  const saved = useSession((s) => s.saved)
  const master = useSettings((s) => s.master)
  const update = useUpdate()
  const total = useProject((s) => s.project.tracks.reduce((sum, t) => sum + t.notes.length, 0))
  return (
    <footer>
      <div className="views">
        <Btn
          icon={KeyboardMusic}
          label="가상 건반 (K)"
          on={keyboard}
          click={() => {
            showKeyboard(!keyboard)
          }}
        >
          <span>건반</span>
        </Btn>
        <Btn
          icon={BarChart3}
          label="Velocity"
          on={velocity}
          click={() => setSettings({ velocity: !velocity })}
        >
          <span>Velocity</span>
        </Btn>
      </div>
      <TimeDisplay />
      <i />
      <div className="count">
        <Music2 size={14} />
        {sel.size ? sel.size + '개 선택' : total + ' notes'}
      </div>
      <div className="saved" title={saved}>
        {saved.includes('실패') ? <HardDrive size={15} /> : <CloudCheck size={16} />}
        <span>{saved}</span>
      </div>
      {update && (
        <Btn icon={RefreshCw} label="새 버전 적용" click={update}>
          업데이트
        </Btn>
      )}
      <Level label="전체 볼륨" value={master} change={(master) => setSettings({ master })} />
      <i />
      <Btn icon={Command} label="명령 검색 (Ctrl K)" click={() => open('commands')} />
      <Btn icon={KeysIcon} label="사용법과 단축키" click={() => open('help')}>
        <span>단축키</span>
      </Btn>
    </footer>
  )
}
