import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Play, Square, Volume2, VolumeX } from 'lucide-react'
import { audio } from '@/core/audio/player'
import { barTicks, type Section } from '@/core/model'
import { replaceSections, sectionAt } from '@/core/sections'
import { useProject } from '@/stores/project'
import { close, reportError } from '@/stores/editor'
import { editSections } from './actions'
import { useActiveSection } from './state'
import { barRange } from './layout'
import styles from './Mixer.module.css'

const pageSize = 8
type Mix = NonNullable<Section['mix']>

export default function SectionMixer() {
  const project = useProject((s) => s.project)
  const active = useActiveSection()
  const sections = project.sections ?? []
  const [index, setIndex] = useState(() => (active ? sections.indexOf(active) : 0))
  const [overview, showOverview] = useState(false)
  const [page, setPage] = useState(Math.floor(index / pageSize))
  const [edits, setEdits] = useState(() => new Map<string, Mix>())
  const section = sections[index]
  const [playing, setPlaying] = useState(false)
  const counts = useMemo(
    () =>
      project.tracks.map((track) => {
        const counts = new Map<string, number>()
        for (const note of track.notes) {
          const s = sectionAt(project, note.start)
          if (s) counts.set(s.id, (counts.get(s.id) ?? 0) + 1)
        }
        return counts
      }),
    [project],
  )
  useEffect(() => () => audio.stop(), [])
  if (!section) return null
  const mixFor = (s: Section) => edits.get(s.id) ?? s.mix ?? {}
  const mix = mixFor(section)
  const bar = barTicks(project)
  // Page the matrix so large MIDI files do not create millions of controls.
  const columns = sections.slice(page * pageSize, (page + 1) * pageSize)
  function stop() {
    audio.stop()
    setPlaying(false)
  }
  function change(id: string, value: { volume: number; muted: boolean }, target = section) {
    stop()
    const next = { ...mixFor(target), [id]: value }
    if (!value.muted && value.volume === 1) delete next[id]
    setEdits(new Map(edits).set(target.id, next))
  }
  function result() {
    return replaceSections(
      project,
      sections.map((s) => {
        const next = edits.get(s.id)
        if (!next) return s
        return { ...s, mix: Object.keys(next).length ? next : undefined }
      }),
    )
  }
  return (
    <div className={styles.root}>
      <div className={styles.top}>
        <b style={{ color: section.color }}>
          {section.name} · {barRange(section, bar)}
        </b>
        {sections.length > 1 && (
          <button className="btn" aria-pressed={overview} onClick={() => showOverview(!overview)}>
            {overview ? '구간 볼륨' : '전체 악기 구성'}
          </button>
        )}
      </div>
      {overview ? (
        <>
          <p>
            숫자는 구간에서 시작하는 음표 수입니다. 칸을 눌러 음소거하고, 구간 이름을 눌러 볼륨을
            조절하세요.
          </p>
          {sections.length > pageSize && (
            <div className={styles.actions}>
              <button
                className="btn"
                disabled={!page}
                aria-label="이전 구간들"
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft size={16} />
              </button>
              <small>
                {page + 1} / {Math.ceil(sections.length / pageSize)}
              </small>
              <button
                className="btn"
                disabled={(page + 1) * pageSize >= sections.length}
                aria-label="다음 구간들"
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
          <div className={styles.rows}>
            <table className={styles.matrix}>
              <thead>
                <tr>
                  <th>트랙</th>
                  {columns.map((s, i) => (
                    <th key={s.id}>
                      <button
                        style={{ color: s.color }}
                        onClick={() => {
                          stop()
                          setIndex(page * pageSize + i)
                          showOverview(false)
                        }}
                      >
                        {s.name}
                        <small>{barRange(s, bar)}</small>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {project.tracks.map((track, i) => (
                  <tr key={track.id}>
                    <th style={{ color: track.color }}>{track.name}</th>
                    {columns.map((s) => {
                      const setting = mixFor(s)[track.id] ?? { muted: false, volume: 1 }
                      return (
                        <td key={s.id}>
                          <button
                            aria-label={s.name + ' ' + barRange(s, bar) + ' ' + track.name + ' 음소거'}
                            aria-pressed={setting.muted}
                            onClick={() => change(track.id, { ...setting, muted: !setting.muted }, s)}
                          >
                            {setting.muted ? <VolumeX size={15} /> : (counts[i].get(s.id) ?? '·')}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <>
          <p>
            이 구간에서만 트랙의 기본 볼륨에 비율을 곱합니다. 전체 트랙의 음소거와 솔로가 우선합니다.
          </p>
          <div className={styles.rows}>
            {project.tracks.map((track, i) => {
              const setting = mix[track.id] ?? { muted: false, volume: 1 }
              const { muted, volume } = setting
              const Mute = muted ? VolumeX : Volume2
              return (
                <div key={track.id} className={styles.channel}>
                  <div>
                    <strong style={{ color: track.color }}>{track.name}</strong>
                    <small>{counts[i].get(section.id) ?? 0}개 음표</small>
                  </div>
                  <button
                    aria-label={track.name + ' 구간 음소거'}
                    aria-pressed={muted}
                    onClick={() => change(track.id, { volume, muted: !muted })}
                  >
                    <Mute size={16} />
                  </button>
                  <input
                    aria-label={track.name + ' 구간 볼륨'}
                    type="range"
                    min="0"
                    max="200"
                    disabled={muted}
                    value={Math.round(volume * 100)}
                    onChange={(e) => change(track.id, { muted, volume: +e.target.value / 100 })}
                  />
                  <small>{Math.round(volume * 100)}%</small>
                </div>
              )
            })}
          </div>
        </>
      )}
      <div className={styles.actions}>
        <button
          className="btn"
          onClick={() => {
            if (playing) return stop()
            try {
              const song = result()
              setPlaying(true)
              audio.play(song, section.start, section.end, false, false, () => {}, stop)
            } catch (e) {
              stop()
              reportError(e)
            }
          }}
        >
          {playing ? <Square size={14} /> : <Play size={14} />}
          {playing ? '정지' : '미리 듣기'}
        </button>
        {!overview && (
          <button
            className="btn"
            onClick={() => {
              stop()
              setEdits(new Map(edits).set(section.id, {}))
            }}
          >
            초기화
          </button>
        )}
        <button
          className="primary"
          onClick={() => {
            if (!edits.size || editSections(result, section.id)) close()
          }}
        >
          적용
        </button>
      </div>
    </div>
  )
}
