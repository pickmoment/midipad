import { useMemo, useState } from 'react'
import { Trash2, Plus, Check, Crosshair } from 'lucide-react'
import type { Project, Track } from '@/core/model'
import { useActiveSection } from '@/features/sections/state'
import { editPoint, points, type Kind, type Located } from '@/core/editor/events'
import styles from './Events.module.css'

const labels = { controller: '컨트롤 (CC)', pitchBend: '피치 벤드', setTempo: '템포' }
const names: Record<number, string> = {
  1: '모듈레이션',
  7: '볼륨',
  10: '팬',
  11: '익스프레션',
  64: '서스테인',
}

export default function Events({
  project,
  track,
  cursor,
  onChange,
}: {
  project: Project
  track: Track
  cursor: number
  onChange: (p: Project) => void
}) {
  const [kind, setKind] = useState<Kind>('controller')
  const section = useActiveSection()
  const [chosen, setChosen] = useState<Located>()
  const [tick, setTick] = useState(String(Math.round(cursor)))
  const [cc, setCC] = useState('64')
  const [channel, setChannel] = useState(String(track.channel + 1))
  const [value, setValue] = useState('127')
  const [limit, setLimit] = useState(50)
  const tempo = kind === 'setTempo',
    control = kind === 'controller'
  const items = useMemo(
    () =>
      points(project, track).filter(
        (e) => e.type === kind && (!section || (e.tick >= section.start && e.tick < section.end)),
      ),
    [project, track, kind, section],
  )
  const same = items.find(
    (e) => e.tick === +tick && (tempo || (e.channel === +channel - 1 && (!control || e.cc === +cc))),
  )
  function choose(type: Kind, p?: Located) {
    setChosen(p)
    setKind(type)
    setTick(String(p?.tick ?? Math.max(type === 'setTempo' ? 1 : 0, Math.round(cursor))))
    setCC(String(p?.cc ?? 64))
    setChannel(String((p?.channel ?? track.channel) + 1))
    setValue(String(p?.value ?? (type === 'setTempo' ? project.bpm : type === 'controller' ? 127 : 0)))
  }
  return (
    <div className={styles.root}>
      {section && (
        <p>
          {section.name} · {section.start}–{section.end - 1}틱 · 이벤트는 다음 변경까지 유지됩니다.
        </p>
      )}
      <div className={styles.row}>
        {(Object.keys(labels) as Kind[]).map((k) => (
          <button
            key={k}
            aria-pressed={kind === k}
            onClick={() => {
              choose(k)
              setLimit(50)
            }}
          >
            {labels[k]}
          </button>
        ))}
      </div>
      <p>
        {tempo
          ? '시작 BPM은 상단에서 변경하세요. 템포 변화는 모든 트랙에 적용됩니다.'
          : control
            ? 'CC 7 볼륨 · 10 팬 · 11 익스프레션 · 64 서스테인'
            : '중앙값은 0입니다. 음을 낮추려면 음수를 입력하세요.'}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const next = { type: kind, tick: +tick, value: +value, channel: +channel - 1, cc: +cc }
          onChange(editPoint(project, track, next, chosen ?? same))
          setChosen(undefined)
        }}
      >
        <div className={styles.row}>
          <label>
            위치 (Tick)
            <input
              required
              type="number"
              min={Math.max(tempo ? 1 : 0, section?.start ?? 0)}
              max={section ? section.end - 1 : 0xfffffff}
              value={tick}
              onChange={(e) => setTick(e.target.value)}
            />
          </label>
          <button
            type="button"
            title="재생 헤드 위치로"
            aria-label="재생 헤드 위치로"
            onClick={() => setTick(String(Math.max(tempo ? 1 : 0, Math.round(cursor))))}
          >
            <Crosshair size={16} />
          </button>
          {!tempo && (
            <label>
              채널
              <input
                required
                type="number"
                min={1}
                max={16}
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
              />
            </label>
          )}
          {control && (
            <label>
              CC
              <input
                required
                type="number"
                min={0}
                max={127}
                value={cc}
                onChange={(e) => setCC(e.target.value)}
              />
            </label>
          )}
          <label>
            {tempo ? 'BPM' : '값'}
            <input
              required
              type="number"
              step={tempo ? 0.001 : 1}
              min={tempo ? 4 : control ? 0 : -8192}
              max={tempo ? 999 : control ? 127 : 8191}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
        </div>
        <div className={styles.row}>
          {chosen && (
            <button type="button" onClick={() => choose(kind)}>
              취소
            </button>
          )}
          <button className={styles.action} disabled={!!chosen && !!same && same !== chosen}>
            {chosen || same ? (
              <>
                <Check size={15} />
                이벤트 수정
              </>
            ) : (
              <>
                <Plus size={15} />
                이벤트 추가
              </>
            )}
          </button>
        </div>
      </form>
      <p>
        {chosen && same && same !== chosen
          ? '같은 위치에 이벤트가 있습니다.'
          : (tempo ? '전체 트랙' : track.name) + ' · ' + items.length + '개'}
      </p>
      <div className={styles.list}>
        {!items.length && <p>아직 등록한 이벤트가 없습니다.</p>}
        {items.slice(0, limit).map((p) => (
          <div className={styles.row} key={p.source + '-' + p.index}>
            <button aria-pressed={p === chosen} onClick={() => choose(kind, p)}>
              <span>{p.tick} tick</span>
              <span>
                {tempo
                  ? 'BPM'
                  : 'Ch.' +
                    (p.channel! + 1) +
                    (control ? ' · CC ' + p.cc + ' ' + (names[p.cc!] ?? '') : '')}
              </span>
              <b>{p.value}</b>
            </button>
            <button
              aria-label={p.tick + ' tick 삭제'}
              onClick={() => {
                setChosen(undefined)
                onChange(editPoint(project, track, undefined, p))
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        {items.length > limit && <button onClick={() => setLimit(limit + 50)}>더 보기</button>}
      </div>
    </div>
  )
}
