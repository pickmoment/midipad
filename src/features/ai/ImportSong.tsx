import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ClipboardPaste,
  Play,
  Square,
  WandSparkles,
  CheckCircle2,
  Undo2,
} from 'lucide-react'
import { parseSong } from '@/core/ai/parse'
import { repairPrompt } from '@/core/ai/prompt'
import { applySectionSong, applySong, sectionPreviewRange, sectionSongProblem } from '@/core/ai/transfer'
import { audio } from '@/core/audio/player'
import { barTicks, type Project, type Section } from '@/core/model'
import { commit, switchProject } from '@/features/project/session'
import { useProject } from '@/stores/project'
import { cursor, tick } from '@/stores/playback'
import { setSettings } from '@/stores/settings'
import { close, notify } from '@/stores/editor'
import { useDraft } from './draft'
import CopyButton from './CopyButton'
import styles from './Ai.module.css'

type Song = ReturnType<typeof parseSong>
type Target = 'new' | 'add' | 'replace' | 'section' | 'layer'
function inspect(raw: string, project: Project) {
  if (!raw.trim()) return {}
  try {
    return { song: parseSong(raw, project) }
  } catch (e) {
    return { error: (e as Error).message }
  }
}

function Summary({ song }: { song: Song }) {
  const { project: p, bars } = song
  const count = p.tracks.reduce((sum, t) => sum + t.notes.length, 0)
  return (
    <div className={styles.summary}>
      <div className={styles.row}>
        <CheckCircle2 size={17} />
        <b>{p.name}</b>
      </div>
      <div className={styles.stats}>
        <span>{p.bpm} BPM</span>
        <span>
          {p.numerator}/{p.denominator}
        </span>
        {p.keyName && <span>{p.keyName}</span>}
        <span>{bars}마디</span>
        <span>{p.tracks.length}트랙</span>
        <span>음표 {count.toLocaleString()}개</span>
      </div>
      <div className={styles.tracks}>
        {p.tracks.map((t) => (
          <div key={t.id}>
            <span title={t.name}>
              <i style={{ background: t.color }} />
              {t.name}
            </span>
            <svg viewBox="0 0 500 26" preserveAspectRatio="none" aria-hidden="true">
              {t.notes
                .filter((_, index) => index % Math.ceil(t.notes.length / 600) === 0)
                .map((n) => (
                  <rect
                    key={n.id}
                    x={(n.start * 500) / (bars * barTicks(p))}
                    width={Math.max(1, (n.duration * 500) / (bars * barTicks(p)) - 0.7)}
                    height={3}
                    y={Math.max(0, Math.min(23, 12 - (n.pitch - (t.channel === 9 ? 42 : 60)) * 0.42))}
                    rx={1}
                    fill={t.color}
                    opacity={0.4 + n.velocity / 215}
                  />
                ))}
            </svg>
            <small>{t.notes.length}</small>
          </div>
        ))}
      </div>
    </div>
  )
}

function Apply({ song, section }: { song: Song; section?: Section }) {
  const project = useProject((s) => s.project)
  const selection = useProject((s) => s.selection)
  const raw = useDraft((s) => s.raw)
  const language = useDraft((s) => s.options?.language ?? 'ko')
  const [target, setTarget] = useState<Target>(section ? 'section' : 'new')
  const [playing, setPlaying] = useState(false)
  const [transitions, setTransitions] = useState(false)
  const [error, setError] = useState('')
  const progress = useRef<HTMLProgressElement>(null)
  const position = Math.round(cursor())
  const p = song.project
  const problem = section ? sectionSongProblem(project, section, p, song.bars) : ''
  const previewSection = section && !problem ? section : undefined
  function sectionResult(range: Section) {
    return applySectionSong(project, range, p, song.bars, {
      source: 'ai',
      layer: target === 'layer',
    }).result
  }
  function stop() {
    audio.stop()
    setPlaying(false)
    if (progress.current) progress.current.value = 0
  }
  useEffect(() => () => audio.stop(), [])
  function listen() {
    if (playing) {
      stop()
      return
    }
    try {
      setError('')
      setPlaying(true)
      const preview = previewSection ? sectionResult(previewSection).project : p
      const { start, end } = previewSection
        ? sectionPreviewRange(preview, previewSection, transitions)
        : { start: 0, end: barTicks(p) * song.bars }
      audio.play(
        preview,
        start,
        end,
        false,
        false,
        (tick) => {
          if (progress.current) progress.current.value = (tick - start) / (end - start)
        },
        stop,
      )
    } catch (reason) {
      stop()
      setError((reason as Error).message)
    }
  }
  function apply() {
    stop()
    try {
      if (target === 'section' || target === 'layer') {
        if (!section) return
        const result = sectionResult(section)
        commit(result.project)
        useProject.setState({ trackId: result.trackId, selection: result.selection })
        tick(section.start)
        close()
      } else if (target === 'new') {
        switchProject(p)
        if (song.key) setSettings(song.key)
      } else {
        const next = applySong(project, p, target, selection, position)
        commit(next.project)
        useProject.setState({ trackId: next.trackId, selection: next.selection })
        close()
      }
      useDraft.setState({ raw: '', tab: 'generate', options: null, scope: 0 })
      notify(p.tracks.length + '개 트랙을 적용했습니다. Ctrl Z로 취소할 수 있어요.')
    } catch (reason) {
      setError((reason as Error).message)
    }
  }
  return (
    <>
      <div className={styles.row}>
        <button onClick={listen}>
          {playing ? <Square size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
          {playing ? '정지' : '미리 듣기'}
        </button>
        <progress aria-label="미리 듣기 진행률" ref={progress} max={1} value={0} />
        {previewSection && (
          <label className={styles.audition}>
            <input
              type="checkbox"
              checked={transitions}
              onChange={(e) => {
                stop()
                setTransitions(e.target.checked)
              }}
            />
            앞뒤 한 마디씩 함께 듣기
          </label>
        )}
      </div>
      <label>
        적용 방법
        <select
          value={target}
          onChange={(e) => {
            stop()
            setTarget(e.target.value as Target)
            setError('')
          }}
        >
          {section ? (
            <>
              <option value="section">구간에 적용 · 기존 AI 음표 교체</option>
              <option value="layer">구간에 추가 · 기존 연주 유지</option>
            </>
          ) : (
            <>
              <option value="new">새 프로젝트로 열기</option>
              <option value="add">현재 프로젝트에 트랙 추가</option>
              <option value="replace" disabled={!selection.size}>
                선택한 노트 교체 ({selection.size}개)
              </option>
            </>
          )}
        </select>
      </label>
      <small>
        {section
          ? `‘${section.name}’ 시작점부터 현재 템포(${project.bpm} BPM)로 적용합니다. ` +
            (target === 'layer'
              ? '기존 연주와 함께 재생합니다.'
              : '이 구간에서 AI로 가져온 음표 중 수정하지 않은 음표만 교체합니다.')
          : target === 'new'
            ? '지금 작업은 최근 프로젝트에 보관합니다.'
            : target === 'add'
              ? '현재 재생 위치(' +
                position +
                '틱)에 새 트랙을 추가합니다. 기존 곡의 템포와 박자를 유지합니다.'
              : '첫 선택 음부터 트랙 순서대로 교체합니다. 선택한 트랙 수와 입력 트랙 수가 같아야 하며 기존 악기와 템포를 유지합니다.'}
      </small>
      {problem && (
        <div className={styles.issues}>
          <div role="alert">{problem}</div>
          <CopyButton
            label="구간에 맞게 AI 수정 요청 복사"
            text={repairPrompt(raw, [problem, ...song.warnings], language)}
          />
        </div>
      )}
      {error && <div role="alert">{error}</div>}
      <div className={styles.footer}>
        <small>
          {previewSection
            ? '미리 듣기로 적용 후의 구간을 확인하세요.'
            : '미리 듣기는 입력 악보 기준입니다.'}
        </small>
        <button className={styles.action} onClick={apply} disabled={!!problem}>
          <ArrowDownToLine size={16} />
          가져오기
        </button>
      </div>
    </>
  )
}

export default function ImportSong({ example, section }: { example: string; section?: Section }) {
  const p = useProject((s) => s.project)
  const raw = useDraft((s) => s.raw)
  const language = useDraft((s) => s.options?.language ?? 'ko')
  const [previous, setPrevious] = useState('')
  const [pasteError, setPasteError] = useState('')
  const area = useRef<HTMLTextAreaElement>(null)
  const { song, error } = useMemo(() => inspect(raw, p), [raw, p])
  const problems = song?.warnings ?? (error ? [error] : [])
  function set(value: string, original = '') {
    setPrevious(original)
    setPasteError('')
    useDraft.setState({ raw: value })
  }
  async function paste() {
    try {
      const value = await navigator.clipboard.readText()
      if (!value) throw Error()
      set(value)
    } catch {
      setPasteError('입력 칸에 직접 붙여넣으세요.')
      area.current?.focus()
    }
  }
  return (
    <>
      <div className={styles.section}>
        <div className={styles.between}>
          <b>AI 응답</b>
          <div className={styles.row}>
            {raw ? (
              <button className={styles.link} onClick={() => set('')}>
                비우기
              </button>
            ) : (
              <button className={styles.link} onClick={() => set(example)}>
                예시 넣기
              </button>
            )}
            <button onClick={paste}>
              <ClipboardPaste size={14} />
              붙여넣기
            </button>
          </div>
        </div>
        <textarea
          className={styles.raw}
          ref={area}
          aria-label="AI 응답"
          value={raw}
          spellCheck={false}
          onChange={(e) => set(e.target.value)}
          placeholder={'AI가 작성한 악보를 붙여넣으세요. 코드 블록도 읽을 수 있어요.\n\n' + example}
        />
        {pasteError && <small>{pasteError}</small>}
        {previous && (
          <button className={styles.link} onClick={() => set(previous)}>
            <Undo2 size={14} />
            보정 전으로
          </button>
        )}
      </div>
      {song && <Summary song={song} />}
      {problems.length > 0 && (
        <div className={styles.issues}>
          <strong>{error ? '악보를 확인해 주세요' : '박자 확인 · ' + problems.length + '건'}</strong>
          <div role="alert">
            {problems.slice(0, 6).map((msg, i) => (
              <div key={i}>{msg}</div>
            ))}
            {problems.length > 6 && <small>외 {problems.length - 6}건</small>}
          </div>
          <div className={styles.row}>
            {song?.corrected && (
              <button onClick={() => set(song.corrected!, raw)}>
                <WandSparkles size={14} />
                쉼표로 자동 보정
              </button>
            )}
            <CopyButton label="AI 수정 요청 복사" text={repairPrompt(raw, problems, language)} />
          </div>
        </div>
      )}
      {song && (
        <Apply key={song.project.tracks[0].id + (section?.id ?? '')} song={song} section={section} />
      )}
      {!raw.trim() && (
        <small>
          적용하기 전에 박자와 악기를 확인하고 미리 들을 수 있습니다. 내보낸 .txt 파일은 상단 열기에서
          불러오세요.
        </small>
      )}
    </>
  )
}
