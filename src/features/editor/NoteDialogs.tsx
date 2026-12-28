import { AudioLines } from 'lucide-react'
import { pitchName } from '@/core/model'
import { patch } from '@/features/project/session'
import { useActiveSection, sectionNotes } from '@/features/sections/state'

import { actions } from '@/features/editor/tools'
import { apply } from '@/features/editor/commands'
import { useEditor, setEditor, close } from '@/stores/editor'
import { useSettings, stepTicks } from '@/stores/settings'
import { useProject, activeTrack } from '@/stores/project'
import { open } from '@/stores/playback'

export default function NoteDialogs() {
  const dialog = useEditor((s) => s.dialog)
  const edit = useEditor((s) => s.edit)
  const t = useProject(activeTrack)
  const section = useActiveSection()
  const count = sectionNotes(t.notes, section).length
  const sel = useProject((s) => s.selection)
  const note = useEditor((s) => s.note)
  const p = useProject((s) => s.project)
  const division = useSettings((s) => s.division)
  const step = stepTicks(p.ppq, division)
  const editInfo = actions.find((a) => a[0] === edit)!
  return (
    <>
      {dialog === 'edit' && (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            const n = new FormData(e.currentTarget).get('amount')
            apply(edit, n ? Number(n) : undefined)
          }}
        >
          <p>
            {sel.size
              ? '선택한 노트 ' + sel.size + '개'
              : (section ? section.name + ' 구간 · ' : '') + t.name + ' 트랙의 노트 ' + count + '개'}
            에 적용합니다.
          </p>
          <button type="button" className="btn" onClick={() => open('events')}>
            <AudioLines size={16} />
            MIDI 이벤트 · CC, 피치 벤드, 템포
          </button>
          <div className="options">
            {actions.map(([a, s]) => (
              <button
                type="button"
                className={a === edit ? 'chosen' : ''}
                key={a}
                onClick={() => setEditor({ edit: a })}
              >
                {s}
              </button>
            ))}
          </div>
          {editInfo[2] !== undefined && (
            <label key={edit}>
              {editInfo[1]}
              <input
                name="amount"
                type="number"
                required
                defaultValue={edit === 'length' ? Math.round(step) : editInfo[2]}
                min={editInfo[3]}
                max={editInfo[4]}
                step={edit === 'stretch' ? 0.1 : 1}
              />
            </label>
          )}
          <button className="primary" disabled={!sel.size && !count}>
            적용
          </button>
        </form>
      )}
      {dialog === 'note' && note && (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            const d = new FormData(e.currentTarget)
            const next = {
              ...note,
              pitch: Number(d.get('pitch')),
              velocity: Number(d.get('velocity')),
              duration: Number(d.get('duration')),
              start: Number(d.get('start')),
            }
            patch({ notes: t.notes.map((n) => (n.id === note.id ? next : n)) })
            close()
          }}
        >
          {(
            [
              ['pitch', '음 높이 · ' + pitchName(note.pitch), 0, 127],
              ['start', '시작 (틱)', 0, 268435455],
              ['duration', '길이 (틱)', 1, 268435455],
              ['velocity', '세기', 1, 127],
            ] as const
          ).map(([name, label, min, max]) => (
            <label key={name}>
              {label}
              <input type="number" name={name} required defaultValue={note[name]} min={min} max={max} />
            </label>
          ))}
          <button className="primary">적용</button>
        </form>
      )}
    </>
  )
}
