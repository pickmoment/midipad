import { useMemo, useRef, useState } from 'react'
import {
  FileAudio,
  Mic,
  Play,
  Square,
  WandSparkles,
  Plus,
  FileMusic,
  Piano,
  AudioLines,
} from 'lucide-react'
import { audio } from '@/core/audio/player'
import { useAudioModel } from '@/services/audioModel'
import AudioModel from './AudioModel'
import { instruments } from '@/core/project'
import { sampleRate, type Mode } from '@/core/transcription/types'
import { transcribedTrack } from '@/core/transcription/track'
import { applySong } from '@/core/ai/transfer'
import { audioFormats } from '@/features/project/files'
import { commit, switchProject } from '@/features/project/session'
import { close, notify } from '@/stores/editor'
import { cursor } from '@/stores/playback'
import { useActiveSection } from '@/features/sections/state'
import { useProject } from '@/stores/project'
import { canRecord, fileMB, fileSeconds, recordingSeconds } from './input'
import { useAnalysis } from './useAnalysis'
import { RecordingTime, Waveform } from './Waveform'
import styles from './Transcribe.module.css'

export default function Transcribe() {
  const project = useProject((s) => s.project)
  const picker = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<Mode>('melody')
  const { status } = useAudioModel(mode === 'polyphony')
  const needsModel = mode === 'polyphony' && status !== 'installed'
  const [sensitivity, setSensitivity] = useState(50)
  const [minDurationMs, setMinimum] = useState(100)
  const [division, setDivision] = useState(0)
  const [program, setProgram] = useState(0)
  const [trim, setTrim] = useState(true)
  const [standalone, setStandalone] = useState(false)
  const {
    source,
    selectRange,
    phase,
    progress,
    error,
    setError,
    notes,
    reset,
    record,
    read,
    analyze,
    cancel,
    playing,
    setPlaying,
    stop,
  } = useAnalysis()
  const recording = phase === 'recording'
  const busy = phase !== 'idle'
  const section = useActiveSection()
  const position = standalone ? 0 : (section?.start ?? Math.round(cursor()))
  const name =
    source?.name
      .replace(/\.[^.]+$/, '')
      .trim()
      .slice(0, 100) || '오디오'
  const base = useMemo(() => {
    if (!standalone) return project
    const { ppq, bpm, numerator, denominator } = project
    return { name, ppq, bpm, numerator, denominator, tracks: [] }
  }, [project, standalone, name])
  const track = useMemo(
    () => transcribedTrack(base, notes, name, program, position, division, trim),
    [base, notes, name, program, position, division, trim],
  )
  const ready = track.notes.length > 0

  function preview(kind: 'original' | 'midi') {
    stop()
    if (playing === kind || !source) return
    try {
      setPlaying(kind)
      if (kind === 'original')
        audio.playSamples(source.samples.subarray(source.start, source.end), sampleRate, stop)
      else {
        const end = track.notes.reduce((last, n) => Math.max(last, n.start + n.duration), 0)
        audio.play({ ...base, tracks: [track] }, position, end, false, false, () => {}, stop)
      }
    } catch {
      stop()
      setError('소리를 재생할 수 없습니다. 브라우저의 오디오 설정을 확인해 주세요.')
    }
  }

  function apply() {
    stop()
    try {
      if (
        !standalone &&
        section &&
        track.notes.some((n) => n.start < section.start || n.start + n.duration > section.end)
      ) {
        throw Error('변환한 연주가 구간보다 깁니다. 파형 선택을 줄이거나 새 프로젝트로 여세요.')
      }
      // Notes already include the cursor offset and the project's tempo changes.
      const next = applySong(base, { ...base, tracks: [track] }, 'add', new Set(), 0)
      if (standalone) switchProject(next.project)
      else {
        commit(next.project)
        useProject.setState({ trackId: next.trackId, selection: next.selection })
        close()
      }
      notify('음표 ' + track.notes.length + '개를 가져왔습니다. Ctrl Z로 취소할 수 있어요.')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div
      className={styles.panel}
      onDragOver={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onDrop={(e) => {
        e.preventDefault()
        e.stopPropagation()
        const file = e.dataTransfer.files[0]
        if (file && !busy) read(file)
      }}
    >
      <input
        type="file"
        hidden
        accept={audioFormats}
        ref={picker}
        aria-label="오디오 파일 선택"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) read(file)
          e.target.value = ''
        }}
      />
      <div className={styles.source}>
        <div className={styles.row}>
          <button disabled={busy} onClick={() => picker.current?.click()}>
            <FileAudio />
            {source ? '파일 변경' : '파일 불러오기'}
          </button>
          <button
            className={recording ? styles.red : ''}
            disabled={!canRecord() || (busy && !recording)}
            onClick={record}
          >
            {recording ? (
              <>
                <Square />
                녹음 종료
              </>
            ) : (
              <>
                <Mic />
                마이크 녹음
              </>
            )}
          </button>
        </div>
        <div role="status" className={styles.caption}>
          {phase === 'permission' ? (
            '브라우저에서 마이크 사용을 허용해 주세요.'
          ) : recording ? (
            <RecordingTime />
          ) : phase === 'loading' ? (
            '오디오 읽는 중…'
          ) : (
            <>
              MP3, WAV 등 · 최대 {fileSeconds / 60}분, {fileMB} MB · 녹음 {recordingSeconds / 60}분 ·
              기기에서 처리
            </>
          )}
        </div>
        {!canRecord() && (
          <p>녹음은 마이크를 지원하는 브라우저에서 HTTPS 또는 localhost로 접속해 주세요.</p>
        )}
        {source && !recording && <Waveform {...source} selectRange={selectRange} disabled={busy} />}
      </div>
      <fieldset disabled={busy} className={styles.settings}>
        <div className={styles.row} role="group" aria-label="변환 모드">
          <button
            aria-pressed={mode === 'melody'}
            onClick={() => {
              if (mode !== 'melody') {
                reset()
                setMode('melody')
              }
            }}
          >
            <AudioLines />
            단일 멜로디
          </button>
          <button
            aria-pressed={mode === 'polyphony'}
            onClick={() => {
              if (mode !== 'polyphony') {
                reset()
                setMode('polyphony')
              }
            }}
          >
            <Piano />
            AI 화음
          </button>
        </div>
        {needsModel ? (
          <AudioModel onDecline={() => setMode('melody')} />
        ) : (
          <p>
            {mode === 'melody'
              ? '허밍이나 독주처럼 한 번에 한 음씩 들리는 녹음에 적합합니다.'
              : 'Basic Pitch로 동시에 울리는 음을 찾습니다. 반주가 섞이면 오차가 커지고 분석에 시간이 걸릴 수 있어요.'}
          </p>
        )}
        <div className={styles.grid}>
          <label>
            음 감지 감도 <output>{sensitivity}%</output>
            <input
              type="range"
              min="0"
              max="100"
              value={sensitivity}
              aria-label="음 감지 감도"
              onChange={(e) => {
                reset()
                setSensitivity(+e.target.value)
              }}
            />
          </label>
          <label>
            최소 음 길이
            <select
              value={minDurationMs}
              onChange={(e) => {
                reset()
                setMinimum(+e.target.value)
              }}
            >
              {[50, 75, 100, 150, 200, 300].map((ms) => (
                <option key={ms} value={ms}>
                  {ms} ms
                </option>
              ))}
            </select>
          </label>
          <label>
            박자 정렬
            <select
              value={division}
              onChange={(e) => {
                stop()
                setDivision(+e.target.value)
              }}
            >
              <option value={0}>원래 타이밍</option>
              {[4, 8, 16, 32].map((d) => (
                <option key={d} value={d}>
                  1/{d}
                </option>
              ))}
            </select>
          </label>
          <label>
            악기
            <select
              value={program}
              onChange={(e) => {
                stop()
                setProgram(+e.target.value)
              }}
            >
              {Object.entries(instruments)
                .filter(([id]) => +id >= 0)
                .map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={trim}
            onChange={(e) => {
              stop()
              setTrim(e.target.checked)
            }}
          />
          첫 음 앞의 공백 제거
        </label>
      </fieldset>
      {phase === 'analyzing' && (
        <div className={styles.analysis} role="status">
          <span>
            {progress === 0 && mode === 'polyphony'
              ? 'AI 모델 준비 중…'
              : '음표 분석 중… ' + progress + '%'}
          </span>
          <progress max="100" value={progress} />
          <button onClick={cancel}>취소</button>
        </div>
      )}
      {error && (
        <div role="alert" className={styles.red}>
          {error}
        </div>
      )}
      {!busy && (
        <div className={styles.row}>
          <button disabled={!source} onClick={() => preview('original')}>
            {playing === 'original' ? (
              <>
                <Square />
                원본 정지
              </>
            ) : (
              <>
                <Play />
                원본 듣기
              </>
            )}
          </button>
          {ready ? (
            <button onClick={() => preview('midi')}>
              {playing === 'midi' ? (
                <>
                  <Square />
                  MIDI 정지
                </>
              ) : (
                <>
                  <Play />
                  MIDI 미리 듣기
                </>
              )}
            </button>
          ) : (
            <button
              className="primary"
              disabled={!source || needsModel}
              onClick={() => analyze({ mode, sensitivity: sensitivity / 100, minDurationMs })}
            >
              <WandSparkles />
              MIDI로 변환
            </button>
          )}
        </div>
      )}
      {ready && !busy && (
        <>
          <div className={styles.result}>
            <strong role="status">음표 {track.notes.length.toLocaleString()}개</strong>
            <select
              aria-label="적용 방법"
              value={standalone ? 'new' : 'add'}
              onChange={(e) => {
                stop()
                setStandalone(e.target.value === 'new')
              }}
            >
              <option value="add">
                {section ? section.name + ' 구간에 트랙 추가' : '현재 위치에 트랙 추가'}
              </option>
              <option value="new">새 프로젝트로 열기</option>
            </select>
          </div>
          <button className="primary" onClick={apply}>
            {standalone ? (
              <>
                <FileMusic />새 프로젝트로 열기
              </>
            ) : (
              <>
                <Plus />
                트랙 추가
              </>
            )}
          </button>
        </>
      )}
    </div>
  )
}
