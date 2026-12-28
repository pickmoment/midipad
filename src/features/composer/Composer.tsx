import { useEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, Check, Drum, Music2, Piano, Play, Plus, Square, Type, X } from 'lucide-react'
import { audio } from '@/core/audio/player'
import { arpeggiate, drumPattern, drumPresets, fillDrums } from '@/core/music/patterns'
import { parsePhrase } from '@/core/music/parser'
import { scaleChords } from '@/core/music/scales'
import { chordPitches } from '@/core/music/chords'
import {
  barTicks,
  MAX_NOTES,
  pitchName,
  uid,
  type Note,
  type Project,
  type Track,
  type Section,
} from '@/core/model'
import { drumNames } from '@/core/project'
import { importText } from '@/features/ai/draft'
import styles from './Composer.module.css'

interface Props {
  section?: Section
  project: Project
  track: Track
  selected: Note[]
  step: number
  cursor: number
  root: number
  mode: 'major' | 'minor'
  onInsert: (notes: Note[], replaceSelection?: boolean) => void
  onClose: () => void
}

const examples = [
  ['멜로디', 'C4:8 E4:8 G4:4 A4:8 G4:8 E4:4'],
  ['계이름', '도 레 미 도 | 미 파 솔 -'],
  ['코드 진행', 'Cmaj7 | Am7 | Dm7 | G7'],
  ['동시음', '[C4:2 E4:4@72 G4:8]@90 [도 미 솔]:4@105 R:4'],
  ['반복', '([도미솔]:8@100 R:8 솔:4@75)*2'],
]
const tabs = [
  ['text', '텍스트', Type],
  ['chord', '코드', Piano],
  ['arp', '아르페지오', AudioLines],
  ['drum', '드럼 패턴', Drum],
] as const
type Tab = (typeof tabs)[number][0]
const directions = [
  ['up', '상행'],
  ['down', '하행'],
  ['updown', '왕복'],
] as const
const pitches = [36, 38, 39, 42, 46]

function MiniRoll({ notes, start, length }: { notes: Note[]; start: number; length: number }) {
  const lowest = notes.reduce((v, n) => Math.min(v, n.pitch), 127)
  const highest = notes.reduce((v, n) => Math.max(v, n.pitch), 0)
  const gap = Math.min(8, 56 / Math.max(1, highest - lowest))
  const mid = (lowest + highest) / 2
  // Bound the SVG size for large selections.
  const stride = Math.max(1, Math.ceil(notes.length / 1500))
  return (
    <svg viewBox="0 0 420 72" preserveAspectRatio="none" aria-hidden>
      {notes
        .filter((_, i) => i % stride === 0)
        .map((n) => (
          <rect
            key={n.id}
            rx="1.4"
            x={((n.start - start) * 420) / length}
            y={33 + (mid - n.pitch) * gap}
            height={Math.max(2, Math.min(6, gap - 1))}
            width={Math.max(1, (n.duration * 420) / length - 1.5)}
            opacity={0.45 + (0.55 * n.velocity) / 127}
          />
        ))}
    </svg>
  )
}

export default function Composer({
  section,
  project,
  track,
  selected,
  step,
  cursor,
  root,
  mode,
  onInsert,
  onClose,
}: Props) {
  const { ppq } = project
  const bar = barTicks(project)
  const drumTrack = track.channel === 9
  const [tab, setTab] = useState<Tab>(drumTrack ? 'drum' : 'text')
  const [text, setText] = useState(examples[0][1])
  const [key, setKey] = useState(root)
  const [scale, setScale] = useState(mode)
  const [inversion, setInversion] = useState(0)
  const [progression, setProgression] = useState<number[]>([])
  const [direction, setDirection] = useState<(typeof directions)[number][0]>('up')
  const [rate, setRate] = useState(step)
  const [preset, setPreset] = useState(drumPresets[0])
  const [fill, setFill] = useState(!!section)
  const [ending, setEnding] = useState(false)
  const bars = section ? (section.end - section.start) / bar : 1
  const [hits, setHits] = useState(() => (drumTrack ? drumPattern(preset, ppq, cursor, bar) : []))
  const [audition, setAudition] = useState<Note[] | null>(null)
  const marker = useRef<HTMLDivElement>(null)
  const chords = useMemo(() => scaleChords(key, scale), [key, scale])

  const { notes, error, phraseEnd } = useMemo(() => {
    try {
      let notes: Note[]
      if (tab === 'drum') {
        notes = section && fill ? fillDrums(hits, cursor, section.end, bar, ending) : hits
      } else if (tab === 'text') {
        const phrase = parsePhrase(text, ppq, step, cursor, 96, bar)
        return { notes: phrase.notes, error: '', phraseEnd: phrase.end }
      } else if (tab === 'chord') {
        notes = progression.flatMap((degree, i) =>
          chordPitches(chords[degree], 4, inversion).map((pitch) => ({
            id: uid(),
            pitch,
            start: Math.round(cursor + i * bar),
            duration: Math.round(bar),
            velocity: 92,
          })),
        )
      } else notes = arpeggiate(selected, rate, direction)
      return { notes, error: '' }
    } catch (e) {
      return { notes: [], error: e instanceof Error ? e.message : '입력을 확인해 주세요.' }
    }
  }, [
    tab,
    hits,
    section,
    fill,
    ending,
    text,
    ppq,
    step,
    cursor,
    bar,
    progression,
    chords,
    inversion,
    selected,
    rate,
    direction,
  ])

  const start = tab === 'arp' && notes.length ? notes[0].start : cursor
  const end =
    tab === 'drum'
      ? section && fill
        ? section.end
        : Math.round(cursor + bar)
      : notes.reduce((v, n) => Math.max(v, n.start + n.duration), phraseEnd ?? start)

  const playing = audition === notes
  const exceeds = section && (start < section.start || end > section.end)
  const tooMany =
    project.tracks.reduce((sum, t) => sum + t.notes.length, 0) +
      notes.length -
      (tab === 'arp' ? selected.length : 0) >
    MAX_NOTES
  function stop() {
    audio.stop()
    setAudition(null)
  }
  useEffect(() => {
    return () => audio.stop()
  }, [notes])

  function listen() {
    if (playing) return stop()
    setAudition(notes)
    const solo = { ...track, notes, muted: false, volume: track.volume || 1 }
    audio.play(
      { ...project, tracks: [solo] },
      start,
      end,
      false,
      false,
      (tick) => {
        if (marker.current) marker.current.style.left = (100 * (tick - start)) / (end - start) + '%'
      },
      () => setAudition(null),
    )
  }

  function insert() {
    if (!notes.length) return
    stop()
    onInsert(notes, tab === 'arp')
    onClose()
  }

  function toggleHit(pitch: number, at: number) {
    setPreset('')
    const exists = hits.find((n) => n.pitch === pitch && n.start === at)
    if (exists) setHits(hits.filter((n) => n !== exists))
    else {
      audio.preview(track, pitch, 100)
      setHits([
        ...hits,
        { id: uid(), pitch, start: at, duration: Math.max(1, Math.round(bar / 32)), velocity: 100 },
      ])
    }
  }

  return (
    <div className={styles.root}>
      {section && (
        <p>
          {section.name} · {+bars.toFixed(3)}마디 ·{' '}
          {tab === 'arp' ? '선택한 화음 교체' : '구간 시작부터 삽입'}
        </p>
      )}
      <div className={styles.tabs} aria-label="입력 방식">
        {tabs
          .filter(([id]) => (drumTrack ? id === 'drum' || id === 'text' : id !== 'drum'))
          .map(([id, label, Icon]) => (
            <button key={id} aria-pressed={id === tab} onClick={() => setTab(id)}>
              <Icon size={15} />
              {label}
            </button>
          ))}
      </div>

      {tab === 'text' && (
        <>
          <div className={styles.presets}>
            <span>예시</span>
            {examples.map(([label, value]) => (
              <button key={label} aria-pressed={text === value} onClick={() => setText(value)}>
                {label}
              </button>
            ))}
          </div>
          <textarea
            aria-label="음표 또는 코드 입력"
            spellCheck={false}
            value={text}
            maxLength={6000}
            onPaste={(e) => {
              const value = e.clipboardData.getData('text')
              if (/^\s*@(track|bpm|title|time|key|note)\s/im.test(value)) {
                e.preventDefault()
                importText(value)
              }
            }}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setText(e.target.value)}
            placeholder="C4 D4 E4 G4"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault()
                insert()
              }
            }}
          />
          <div className={[styles.caption, styles.syntax].join(' ')}>
            <span>
              <code>C4:8</code> 8분음표
            </span>
            <span>
              <code>R:4</code> 4분쉼표
            </span>
            <span>
              <code>-</code> 연장
            </span>
            <span>
              <code>|</code> 마디 구분
            </span>
            <span>
              <code>[도 미 솔]</code> 동시음
            </span>
            <span>
              <code>@80</code> 세기
            </span>
            <span>
              <code>(도 레)*2</code> 두 번 반복
            </span>
          </div>
          <details className={styles.guide}>
            <summary>음마다 길이와 세기를 다르게 주려면?</summary>
            <code>[C4:2 E4:4@72 G4:8]@90 A4</code>
            <p>
              도·미·솔을 함께 시작합니다. 도는 2분음표, 미는 4분음표, 솔은 8분음표입니다. 가장 긴 도가
              끝나면 라가 시작됩니다.
            </p>
            <p>
              세기는 1~127 사이로 지정합니다. 위 예시에서 미는 72, 도와 솔은 90입니다. 점쉼표는 R:4. 또는
              쉼:4.처럼 입력하세요.
            </p>
          </details>
        </>
      )}

      {tab === 'chord' && (
        <>
          <div className={styles.row}>
            <select aria-label="으뜸음" value={key} onChange={(e) => setKey(+e.target.value)}>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={i}>
                  {pitchName(i + 60).slice(0, -1)}
                </option>
              ))}
            </select>
            <select
              aria-label="음계"
              value={scale}
              onChange={(e) => setScale(e.target.value as Props['mode'])}
            >
              <option value="major">장조</option>
              <option value="minor">단조</option>
            </select>
            <select
              aria-label="자리바꿈"
              value={inversion}
              onChange={(e) => setInversion(+e.target.value)}
            >
              <option value={0}>기본 위치</option>
              <option value={1}>1전위</option>
              <option value={2}>2전위</option>
            </select>
          </div>
          <div className={styles.chords}>
            {chords.map((symbol, i) => (
              <button
                key={symbol}
                onClick={() => {
                  setProgression([...progression, i])
                  chordPitches(symbol, 4, inversion).forEach((pitch) => audio.preview(track, pitch, 92))
                }}
              >
                {symbol}
              </button>
            ))}
          </div>
          <div className={styles.row}>
            <span>코드 진행 · 코드당 한 마디</span>
            <button disabled={!progression.length} onClick={() => setProgression([])}>
              비우기
            </button>
          </div>
          <div className={styles.sequence}>
            {!progression.length && <span>위 코드를 눌러 순서대로 추가하세요.</span>}
            {progression.map((degree, i) => (
              <button
                key={i}
                aria-label={`${i + 1}번째 ${chords[degree]} 삭제`}
                onClick={() => setProgression(progression.filter((_, j) => i !== j))}
              >
                {chords[degree]}
                <X size={12} />
              </button>
            ))}
          </div>
        </>
      )}

      {tab === 'arp' && (
        <>
          <div className={styles.caption}>선택한 화음을 한 음씩 순서대로 연주하도록 바꿉니다.</div>
          <div className={styles.row}>
            <span>진행 방향</span>
            {directions.map(([value, label]) => (
              <button key={value} aria-pressed={direction === value} onClick={() => setDirection(value)}>
                {label}
              </button>
            ))}
          </div>
          <div className={styles.row}>
            <span>음 간격</span>
            <select aria-label="아르페지오 간격" value={rate} onChange={(e) => setRate(+e.target.value)}>
              {[...new Set([step, ppq, ppq / 2, ppq / 4, ppq / 8])]
                .sort((a, b) => b - a)
                .map((n) => (
                  <option key={n} value={n}>
                    1/{+((ppq * 4) / n).toFixed(2)}
                    {n === step ? ' (그리드)' : ''}
                  </option>
                ))}
            </select>
          </div>
        </>
      )}

      {tab === 'drum' && (
        <>
          {section && (
            <div className={styles.row}>
              <label>
                <input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} /> 구간
                채우기
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={ending}
                  disabled={!fill}
                  onChange={(e) => setEnding(e.target.checked)}
                />{' '}
                마지막 마디 필인
              </label>
            </div>
          )}
          <div className={styles.presets}>
            {drumPresets.map((name) => (
              <button
                key={name}
                aria-pressed={name === preset}
                onClick={() => {
                  setPreset(name)
                  setHits(drumPattern(name, ppq, cursor, bar))
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <div className={styles.sequencer}>
            {pitches.map((pitch) => (
              <div className={styles.steps} key={pitch}>
                <span>{drumNames[pitch]}</span>
                {Array.from({ length: 16 }, (_, i) => {
                  const at = Math.round(cursor + (i * bar) / 16)
                  const hit = hits.find((n) => n.pitch === pitch && n.start === at)
                  return (
                    <button
                      key={i}
                      aria-label={drumNames[pitch] + ' ' + (i + 1)}
                      aria-pressed={!!hit}
                      style={{ opacity: hit && hit.velocity < 80 ? 0.6 : 1 }}
                      onClick={() => toggleHit(pitch, at)}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </>
      )}

      <div className={styles.roll}>
        {notes.length ? (
          <MiniRoll notes={notes} start={start} length={end - start} />
        ) : (
          <span role="status" className={error ? styles.error : ''}>
            {error ||
              (tab === 'arp'
                ? '피아노 롤에서 화음을 먼저 선택하세요.'
                : '입력한 노트가 여기에 표시됩니다.')}
          </span>
        )}
        <div className={styles.marker} hidden={!playing} ref={marker} />
      </div>
      {(exceeds || tooMany) && (
        <p role="alert">
          {tooMany
            ? '음표가 20만 개를 넘습니다.'
            : '선택한 구간을 벗어납니다. 입력을 줄이거나 전체 곡으로 전환하세요.'}
        </p>
      )}
      <div className={styles.footer}>
        <button disabled={!notes.length} onClick={listen}>
          {playing ? <Square size={13} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
          {playing ? '정지' : '미리 듣기'}
        </button>
        <span>
          <Music2 size={14} /> {notes.length}개
        </span>
        <button
          className={styles.primary}
          disabled={!notes.length || exceeds || tooMany}
          onClick={insert}
        >
          {tab === 'arp' ? (
            <>
              <Check size={16} />
              선택 교체
            </>
          ) : (
            <>
              <Plus size={16} />
              삽입
            </>
          )}
        </button>
      </div>
    </div>
  )
}
