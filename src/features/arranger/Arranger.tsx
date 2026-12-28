import { memo, useEffect, useRef, useState } from 'react'
import { Check, Lock, LockOpen, Play, Plus, Shuffle, Square, WandSparkles } from 'lucide-react'
import { clamp, type Track, type Section } from '@/core/model'
import { useActiveSection } from '@/features/sections/state'
import { letters } from '@/core/music/scales'
import type { Flavor } from '@/core/music/harmony'
import type { Part } from '@/core/music/backing'
import { useArranger } from './useArranger'
import styles from './Arranger.module.css'

const genres: Record<Flavor, string> = {
  pop: '팝',
  ballad: '발라드',
  jazz: '재즈',
  lofi: '로파이',
  bossa: '보사노바',
  house: '하우스',
  citypop: '시티팝',
  cinematic: '시네마틱',
}
const instruments: Record<Part, string> = {
  keys: '피아노',
  bass: '베이스',
  drums: '드럼',
  strings: '스트링',
  guitar: '기타',
}
const parts = Object.keys(instruments) as Part[]
type Arrangement = ReturnType<typeof useArranger>

function Settings({ a }: { a: Arrangement }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <div className={styles.settings}>
      <label>
        멜로디
        <select
          value={a.source}
          title={a.source === 'none' ? '멜로디 없이 반주 만들기' : a.trackName}
          onChange={(e) => a.change({ source: e.target.value as Arrangement['source'] })}
        >
          <option value="none">없음</option>
          <option value="track" disabled={!a.hasTrack}>
            현재 트랙 · {a.trackName}
          </option>
          <option value="selection" disabled={!a.hasSelection}>
            선택 음표 · {a.trackName}
          </option>
        </select>
      </label>
      <label>
        장르
        <select value={a.flavor} onChange={(e) => a.change({ flavor: e.target.value as Flavor })}>
          {Object.entries(genres).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        으뜸음
        <select value={a.root} onChange={(e) => a.change({ root: +e.target.value })}>
          {letters.map((key, i) => (
            <option key={key} value={i}>
              {key}
            </option>
          ))}
        </select>
      </label>
      <label>
        조성
        <select
          value={a.mode}
          onChange={(e) => a.change({ mode: e.target.value as Arrangement['mode'] })}
        >
          <option value="major">장조</option>
          <option value="minor">단조</option>
        </select>
      </label>
      <label>
        마디 수
        <input
          type="number"
          min={1}
          max={64}
          disabled={!!a.section}
          inputMode="numeric"
          value={draft ?? a.bars}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft) {
              const bars = clamp(Math.round(+draft), 1, 64)
              if (bars !== a.bars) a.change({ bars })
            }
            setDraft(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
      </label>
    </div>
  )
}

// One SVG path per instrument keeps the preview small even for long arrangements.
const NoteLanes = memo(function NoteLanes({
  tracks,
  start,
  duration,
}: {
  tracks: Track[]
  start: number
  duration: number
}) {
  if (!tracks.length) return null
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${duration} ${tracks.length * 16}`} preserveAspectRatio="none">
      {tracks.map((track, i) => {
        let low = 127
        let high = 0
        for (const note of track.notes) {
          low = Math.min(low, note.pitch)
          high = Math.max(high, note.pitch)
        }
        const d = track.notes
          .map((note) => {
            const y = 16 * i + 8 + (((low + high) / 2 - note.pitch) * 10) / Math.max(high - low, 1)
            return `M${note.start - start} ${y.toFixed(1)}h${note.duration * 0.94}`
          })
          .join('')
        return <path key={track.id} d={d} stroke={track.color} strokeWidth="2.4" fill="none" />
      })}
    </svg>
  )
})

function Chords({ a }: { a: Arrangement }) {
  const strip = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const appended = useRef(false)
  const nameLength = a.symbols.slice(0, 64).reduce((n, s) => Math.max(n, s.length), 4)
  const numberLength = String(a.startBar + a.symbols.length - 1).length
  const barWidth = 32 + 8 * numberLength + 9 * Math.min(12, nameLength)
  useEffect(() => {
    const el = strip.current
    if (el && appended.current) {
      el.scrollLeft = el.scrollWidth
      if (input.current) input.current.scrollLeft = input.current.scrollWidth
    } else if (el && a.activeBar >= 0) {
      const width = el.scrollWidth / a.symbols.length
      const x = a.activeBar * width
      if (x < el.scrollLeft || x + width > el.scrollLeft + el.clientWidth) el.scrollLeft = x
    }
    appended.current = false
  }, [a.activeBar, a.symbols.length, a.progression])

  return (
    <div className={styles.group}>
      <div className={styles.heading}>
        <label htmlFor="chords">코드 진행</label>
        <span id="chord-help" className={styles.hint}>
          공백 또는 | 로 마디 구분
        </span>
        <button
          className={styles.lock}
          aria-pressed={a.locked}
          title={
            a.locked
              ? '고정을 해제하고 추천 진행으로 돌아가기'
              : '장르와 조성을 바꿔도 이 코드를 유지하기'
          }
          onClick={a.toggleLock}
        >
          {a.locked ? <Lock size={14} /> : <LockOpen size={14} />}
          코드 고정
        </button>
        <button onClick={a.recommend}>
          <WandSparkles size={15} />
          코드 추천
        </button>
      </div>
      <input
        id="chords"
        ref={input}
        aria-describedby="chord-help"
        placeholder="C | G/B | Am7 | Fmaj7"
        spellCheck={false}
        maxLength={1024}
        autoCapitalize="off"
        autoComplete="off"
        value={a.progression}
        onChange={(e) => a.change({ progression: e.target.value })}
      />
      {a.error && (
        <div className={styles.error} role="alert">
          {a.error}
        </div>
      )}
      {!!a.symbols.length && a.symbols.length <= 64 && (
        <div ref={strip} className={styles.strip} role="group" aria-label="마디별 코드 듣기">
          <div className={styles.roll} style={{ minWidth: a.symbols.length * barWidth }}>
            {a.symbols.map((s, i) => {
              const label = `${a.startBar + i}마디 ${s} 듣기`
              return (
                <button
                  key={i}
                  title={label}
                  aria-label={label}
                  aria-current={a.activeBar === i ? 'step' : undefined}
                  onClick={() => a.hearChord(s, i)}
                >
                  <small>{a.startBar + i}</small>
                  <b>{s}</b>
                </button>
              )
            })}
            <NoteLanes tracks={a.tracks} start={a.start} duration={a.barTicks * a.symbols.length} />
          </div>
        </div>
      )}
      {a.symbols.length < 64 && !!a.suggestions.length && (
        <div className={styles.next}>
          다음 코드
          {a.suggestions.map((s) => (
            <button
              key={s}
              aria-label={`다음 코드 ${s} 추가`}
              onClick={() => {
                const current = a.progression.trim().replace(/\|+$/, '').trimEnd()
                appended.current = true
                a.change({ progression: current ? current + ' | ' + s : s })
              }}
            >
              <Plus size={13} />
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Backing({ a }: { a: Arrangement }) {
  return (
    <div className={styles.group}>
      <div className={styles.heading}>
        <strong>반주 악기</strong>
        <span>패턴 {a.variation + 1}</span>
        <button onClick={a.vary}>
          <Shuffle size={15} />
          반주 변주
        </button>
      </div>
      <div className={styles.parts}>
        {parts.map((part) => {
          const index = a.parts.indexOf(part)
          const on = index !== -1
          return (
            <button
              key={part}
              aria-pressed={on}
              onClick={() =>
                a.change({ parts: parts.filter((p) => (p === part ? !on : a.parts.includes(p))) })
              }
            >
              {on && <Check size={15} color={a.tracks[index]?.color} />}
              {instruments[part]}
            </button>
          )
        })}
      </div>
      <div className={styles.controls}>
        {(['density', 'swing'] as const).map((name) => {
          const label = name === 'density' ? '밀도' : '스윙'
          return (
            <label key={name}>
              {label}
              <input
                aria-label={label}
                type="range"
                min={0}
                max={100}
                value={a[name]}
                onChange={(e) => a.change({ [name]: +e.target.value })}
              />
              <span>{a[name]}%</span>
            </label>
          )
        })}
        <label>
          <input
            type="checkbox"
            checked={a.smooth}
            onChange={(e) => a.change({ smooth: e.target.checked })}
          />
          코드 부드럽게 연결
        </label>
      </div>
    </div>
  )
}

export default function Arranger() {
  const active = useActiveSection()
  const [useRange, setRange] = useState(true)
  const section = useRange ? active : undefined
  return (
    <div className={styles.root}>
      {active && (
        <label className={styles.range} style={{ borderLeftColor: active.color }}>
          <input type="checkbox" checked={useRange} onChange={(e) => setRange(e.target.checked)} />
          <strong>{active.name} 구간에 맞추기</strong>
          {useRange && <span>수정한 음표는 남기고 이 구간의 자동 반주만 교체합니다.</span>}
        </label>
      )}
      <Editor section={section} key={section?.id} />
    </div>
  )
}

function Editor({ section }: { section?: Section }) {
  const a = useArranger(section)
  const ready = !a.error && !!a.tracks.length
  return (
    <>
      <Settings a={a} />
      <Chords a={a} />
      <Backing a={a} />
      <div className={styles.actions}>
        <div className={styles.placement}>
          <span>{a.startBar}마디부터</span>
          <span>{a.tracks.length}개 트랙</span>
        </div>
        <button disabled={!a.playing && !ready} onClick={a.listen}>
          {a.playing ? (
            <>
              <Square fill="currentColor" size={14} />
              정지
            </>
          ) : (
            <>
              <Play fill="currentColor" size={14} />
              미리 듣기
            </>
          )}
        </button>
        <button className="primary" disabled={!ready} onClick={a.apply}>
          {section ? <Check size={17} /> : <Plus size={17} />}
          {section ? '구간 적용' : '트랙 추가'}
        </button>
      </div>
    </>
  )
}
