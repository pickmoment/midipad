import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Combine,
  Download,
  Eraser,
  ListMusic,
  Maximize2,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { barTicks, colors, uid, type Section } from '@/core/model'
import {
  addSection,
  deleteSectionTime,
  mergeSections,
  moveSection,
  removeSection,
  replaceSections,
  splitSection,
  updateSection,
} from '@/core/sections'
import { Modal } from '@/shared/controls'
import { useEditor } from '@/stores/editor'
import { cursor, open } from '@/stores/playback'
import { useProject } from '@/stores/project'
import { chooseSection, editSections } from './actions'
import { barRange, freeRange, planSections, selectedRange, templates } from './layout'
import styles from './Sections.module.css'

const titles = {
  add: '구간 추가',
  edit: '구간 편집',
  menu: '구간 메뉴',
  split: '구간 분할',
  delete: '구간 및 내용 삭제',
  plan: '자동 구성',
  clear: '모든 구간 해제',
}
export type Mode = keyof typeof titles
type Props = { mode: Mode; active?: Section; changeMode: (mode: Mode) => void; close: () => void }
type Apply = (...args: Parameters<typeof editSections>) => void

function Details({ section, apply }: { section?: Section; apply: Apply }) {
  const p = useProject((s) => s.project)
  const selection = useProject((s) => s.selection)
  const notes = selectedRange(p, selection)
  const n = p.sections?.length ?? 0
  const bar = barTicks(p)
  const free = freeRange(p, cursor())
  const [color, setColor] = useState(section?.color ?? colors[n % colors.length])
  const [range, setRange] = useState<{ start: number | string; count: number | string }>(() =>
    section
      ? { start: section.start / bar + 1, count: (section.end - section.start) / bar }
      : (notes ?? free),
  )
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        const name = String(new FormData(e.currentTarget).get('name')).trim()
        const data = {
          name,
          color,
          start: Math.round((+range.start - 1) * bar),
          end: Math.round((+range.start - 1 + +range.count) * bar),
        }
        if (section) apply((p) => updateSection(p, section.id, data))
        else {
          const id = uid()
          apply((p) => addSection(p, { ...data, id }), id)
        }
      }}
    >
      <label>
        구간 이름
        <input
          name="name"
          defaultValue={section?.name ?? '구간 ' + (n + 1)}
          required
          maxLength={64}
          onFocus={(e) => e.target.select()}
        />
      </label>
      <div className={styles.palette} role="group" aria-label="구간 색상">
        {colors.map((c, i) => (
          <button
            key={c}
            type="button"
            aria-label={['민트', '보라', '파랑', '주황', '분홍', '노랑'][i]}
            aria-pressed={color === c}
            className="swatch"
            style={{ background: c }}
            onClick={() => setColor(c)}
          >
            {color === c && <Check size={16} />}
          </button>
        ))}
      </div>
      <label>
        시작 마디
        <input
          type="number"
          required
          min={1}
          step="any"
          value={range.start}
          onChange={(e) => setRange({ ...range, start: e.target.value })}
        />
      </label>
      <label>
        마디 수
        <input
          type="number"
          required
          min={0}
          step="any"
          value={range.count}
          onChange={(e) => setRange({ ...range, count: e.target.value })}
        />
      </label>
      <small>구간끼리는 겹칠 수 없습니다. 음표 위치는 바뀌지 않습니다.</small>
      <div className={styles.actions}>
        {!section && (
          <button type="button" onClick={() => setRange(free)}>
            {free.start === Math.floor(cursor() / bar) + 1 ? '현재 위치부터' : '다음 빈 마디부터'}
          </button>
        )}
        {notes && (
          <button type="button" onClick={() => setRange(notes)}>
            선택 음표 범위
          </button>
        )}
        <button className="primary">{section ? '저장' : '추가'}</button>
      </div>
    </form>
  )
}

function Plan({ apply, clear }: { apply: Apply; clear: () => void }) {
  const p = useProject((s) => s.project)
  const [template, setTemplate] = useState('')
  const [size, setSize] = useState(4)
  const plan = planSections(p, template, size)
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (plan.length) apply((p) => replaceSections(p, plan), null)
      }}
    >
      <label>
        구성 방식
        <select aria-label="구성 방식" value={template} onChange={(e) => setTemplate(e.target.value)}>
          <option value="">마디별 나누기</option>
          {Object.keys(templates).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <label>
        마디 수
        <input
          type="number"
          min={1}
          max={10000}
          required
          value={size || ''}
          onChange={(e) => setSize(+e.target.value)}
        />
      </label>
      {plan.length > 0 ? (
        <div>
          <div className={styles.preview}>
            {plan.slice(0, 10).map((s) => (
              <span key={s.start} style={{ borderColor: s.color }}>
                {s.name}
              </span>
            ))}
            {plan.length > 10 && <span>…</span>}
          </div>
          <p>
            {plan.length}개 구간 · 총 {Math.round(plan.at(-1)!.end / barTicks(p))}마디
          </p>
          <small>기존 음표는 유지하고 구간과 구간별 설정만 교체합니다.</small>
        </div>
      ) : (
        <small role="alert">구간 길이와 개수를 확인하세요.</small>
      )}
      <div className={styles.actions}>
        {!!p.sections?.length && (
          <button type="button" onClick={clear}>
            모든 구간 해제
          </button>
        )}
        <button className="primary" disabled={!plan.length}>
          적용
        </button>
      </div>
    </form>
  )
}

function Operations({
  active,
  mode,
  changeMode,
  close,
  apply,
}: Props & { active: Section; apply: Apply }) {
  const p = useProject((s) => s.project)
  const sections = p.sections!
  const bar = barTicks(p)
  const { id, name, start, end } = active
  const i = sections.indexOf(active)
  const next = sections[i + 1]
  const label = name + ' · ' + barRange(active, bar)
  if (mode === 'delete')
    return (
      <>
        <p>{label}</p>
        <p>모든 트랙에서 이 구간의 음표와 MIDI 이벤트를 삭제하고 뒤의 내용을 앞으로 당깁니다.</p>
        <div className={styles.actions}>
          <button onClick={close}>취소</button>
          <button className={styles.danger} onClick={() => apply((p) => deleteSectionTime(p, id), null)}>
            내용까지 삭제
          </button>
        </div>
      </>
    )
  if (mode === 'split') {
    const tick = Math.round(cursor())
    const mid = tick > start && tick < end ? tick : Math.floor((start + end) / 2)
    return (
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          const point = Number(new FormData(e.currentTarget).get('point'))
          apply(
            (p) => splitSection(p, id, Math.round((point - 1) * bar)),
            (p) => p.sections?.[i + 1].id,
          )
        }}
      >
        <strong>{label}</strong>
        <label>
          나눌 마디
          <input type="number" name="point" step="any" min={1} defaultValue={mid / bar + 1} required />
        </label>
        <small>입력한 마디부터 새 구간이 시작됩니다. 반 마디는 0.5로 표시합니다.</small>
        <button className="primary">분할</button>
      </form>
    )
  }
  function launch(dialog: 'arranger' | 'ai' | 'sectionMix' | 'export') {
    close()
    open(dialog)
  }
  return (
    <>
      <strong>{label}</strong>
      <div className={'options ' + styles.menu}>
        <button disabled={!i} onClick={() => apply((p) => moveSection(p, id, i - 1))}>
          <ArrowLeft />
          앞으로 이동
        </button>
        <button disabled={!next} onClick={() => apply((p) => moveSection(p, id, i + 1))}>
          <ArrowRight />
          뒤로 이동
        </button>
        <button disabled={end - start < 2} onClick={() => changeMode('split')}>
          <Scissors />
          구간 분할
        </button>
        <button
          disabled={next?.start !== end}
          title="이어진 두 구간을 첫 구간의 설정으로 합치기"
          onClick={() => apply((p) => mergeSections(p, id))}
        >
          <Combine />
          다음 구간과 합치기
        </button>
        <button
          onClick={() => {
            close()
            chooseSection(id, true)
          }}
        >
          <Maximize2 />
          화면에 맞추기
        </button>
        <button onClick={() => launch('sectionMix')}>
          <SlidersHorizontal />
          구간 믹서
        </button>
        <button onClick={() => launch('arranger')}>
          <ListMusic />
          작곡 도우미
        </button>
        <button onClick={() => launch('ai')}>
          <Sparkles />
          AI 작곡
        </button>
        <button onClick={() => launch('export')}>
          <Download />
          구간 내보내기
        </button>
        <button onClick={() => apply((p) => removeSection(p, id), null)}>
          <Eraser />
          구간만 해제
        </button>
      </div>
      <p>이동하면 모든 트랙의 내용도 함께 이동합니다. 구간만 해제하면 음표는 그대로 남습니다.</p>
      <button className={styles.danger} onClick={() => changeMode('delete')}>
        <Trash2 size={15} />
        구간 및 내용 삭제
      </button>
    </>
  )
}

export function SectionDialog(props: Props) {
  const { mode, active, close, changeMode } = props
  const [error, setError] = useState('')
  const apply: Apply = (...args) => {
    if (editSections(...args)) close()
    else setError(useEditor.getState().message)
  }
  return (
    <Modal title={titles[mode]} close={close}>
      <div className={styles.dialog}>
        {mode === 'add' || mode === 'edit' ? (
          <Details section={mode === 'edit' ? active : undefined} apply={apply} />
        ) : mode === 'plan' ? (
          <Plan apply={apply} clear={() => changeMode('clear')} />
        ) : mode === 'clear' ? (
          <>
            <p>모든 구간과 구간별 설정을 해제합니다. 음표와 MIDI 이벤트는 그대로 남습니다.</p>
            <div className={styles.actions}>
              <button onClick={close}>취소</button>
              <button className="primary" onClick={() => apply((p) => replaceSections(p, []), null)}>
                모두 해제
              </button>
            </div>
          </>
        ) : (
          active && <Operations {...props} active={active} apply={apply} />
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Modal>
  )
}
