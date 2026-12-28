import { Grid2X2 } from 'lucide-react'
import { commit } from '@/features/project/session'

import { useEditor, close } from '@/stores/editor'
import { useSettings, setSettings, steps } from '@/stores/settings'
import { useProject } from '@/stores/project'
import { letters as roots } from '@/core/music/scales'

export default function GridDialogs() {
  const p = useProject((s) => s.project)
  const dialog = useEditor((s) => s.dialog)
  const root = useSettings((s) => s.root)
  const mode = useSettings((s) => s.mode)
  const scale = useSettings((s) => s.scale)
  const division = useSettings((s) => s.division)
  const meter = p.numerator + '/' + p.denominator
  const meters = ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8']
  return (
    <>
      {dialog === 'tempo' && (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            const [numerator, denominator] = String(data.get('meter')).split('/').map(Number)
            commit({ ...p, bpm: Number(data.get('bpm')), numerator, denominator })
            close()
          }}
        >
          <label>
            템포 (BPM)
            <input
              autoFocus
              type="number"
              min="4"
              max="999"
              step="any"
              name="bpm"
              required
              defaultValue={p.bpm}
            />
          </label>
          <label>
            박자
            <select name="meter" defaultValue={meter}>
              {[...new Set([meter, ...meters])].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <p>시작 템포와 박자를 설정합니다. 이후의 템포와 박자 변경 이벤트는 파일에 유지됩니다.</p>
          <button className="primary">적용</button>
        </form>
      )}
      {dialog === 'grid' && (
        <div className="options">
          {steps.map((s) => (
            <button
              key={s}
              className={s === division ? 'chosen' : ''}
              onClick={() => {
                setSettings({ division: s, snapping: true })
                close()
              }}
            >
              <Grid2X2 size={16} />
              {s === 12 ? '1/8 셋잇단음표' : s === 24 ? '1/16 셋잇단음표' : '1/' + s}
            </button>
          ))}
        </div>
      )}
      {dialog === 'scale' && (
        <div className="form">
          <label>
            으뜸음
            <select value={root} onChange={(e) => setSettings({ root: +e.target.value })}>
              {roots.map((s, i) => (
                <option key={i} value={i}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            스케일
            <select
              value={mode}
              onChange={(e) => setSettings({ mode: e.target.value as 'major' | 'minor' })}
            >
              <option value="major">Major</option>
              <option value="minor">Minor</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={scale} onChange={() => setSettings({ scale: !scale })} />
            피아노 롤에서 스케일에 맞추기
          </label>
          <button className="primary" onClick={close}>
            완료
          </button>
        </div>
      )}
    </>
  )
}
