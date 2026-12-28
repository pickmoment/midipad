import { Music2, Copy, Trash2, Split, Check, Layers } from 'lucide-react'
import { colors, type Track } from '@/core/model'
import {
  instrument,
  instruments,
  titleFor,
  makeTrack,
  freeChannel,
  copyNote,
  patchTrack,
} from '@/core/project'
import { mergeTracks, splitChannels } from '@/core/editor/edits'
import { audio } from '@/core/audio/player'
import { Btn } from '@/shared/controls'
import { commit, patch } from '@/features/project/session'

import { choose, add } from '@/features/editor/commands'
import { iconOf } from '@/features/tracks/icon'
import { useEditor, notify, close } from '@/stores/editor'
import { useProject, activeTrack, select } from '@/stores/project'
import { open } from '@/stores/playback'

export default function TrackDialogs() {
  const p = useProject((s) => s.project)
  const t = useProject(activeTrack)
  const dialog = useEditor((s) => s.dialog)
  const trackOptions = Object.keys(instruments).map(Number)
  function instrumentList(track?: Track) {
    return (
      <div className="options">
        {trackOptions.map((program) => {
          const Icon = iconOf(program)
          return (
            <button
              key={program}
              className={track && instrument(track) === program ? 'chosen' : ''}
              onClick={() => {
                if (!track) add(makeTrack(p.tracks, program))
                else {
                  const ch =
                    program === -1 ? 9 : track.channel === 9 ? freeChannel(p.tracks) : track.channel
                  const changes = {
                    program: Math.max(0, program),
                    channel: ch,
                    notes: track.notes.map((n) =>
                      (n.channel ?? track.channel) === track.channel ? { ...n, channel: ch } : n,
                    ),
                  }
                  const song = patchTrack(p, track.id, changes)
                  if (p.source && track.sourceIndex !== undefined && ch !== track.channel) {
                    song.source = {
                      ...p.source,
                      tracks: p.source.tracks.map((events, i) =>
                        i !== track.sourceIndex
                          ? events
                          : events.map((e) =>
                              'channel' in e && e.channel === track.channel ? { ...e, channel: ch } : e,
                            ),
                      ),
                    }
                  }
                  commit(song)
                  audio.preview({ ...track, ...changes }, ch === 9 ? 38 : 64, 90)
                }
              }}
            >
              <Icon size={16} />
              {titleFor(program)}
            </button>
          )
        })}
      </div>
    )
  }
  return (
    <>
      {dialog === 'merge' && (
        <div className="menu">
          <p>
            {t.name} 트랙에 합칠 트랙을 선택하세요. 채널이 같은 악기는 하나의 악기로 재생될 수 있습니다.
          </p>
          {p.tracks
            .filter((a) => a !== t)
            .map((a) => (
              <button
                key={a.id}
                onClick={() => {
                  commit(mergeTracks(p, t, a))
                  select(new Set())
                  close()
                }}
              >
                <Music2 />
                {a.name}
              </button>
            ))}
        </div>
      )}
      {dialog === 'add' && instrumentList()}
      {dialog === 'track' && (
        <>
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault()
              const name = String(new FormData(e.currentTarget).get('name')).trim()
              if (name) patch({ name })
              close()
            }}
          >
            <input aria-label="트랙 이름" name="name" required maxLength={100} defaultValue={t.name} />
            <button className="primary">이름 변경</button>
          </form>
          <div className="line">
            {colors.map((c) => (
              <button
                key={c}
                aria-label={c}
                className="swatch"
                style={{ background: c }}
                onClick={() => patch({ color: c })}
              >
                {c === t.color && <Check size={16} />}
              </button>
            ))}
          </div>
          {instrumentList(t)}
          <div className="line">
            <Btn
              icon={Copy}
              label="트랙 복제"
              click={() => {
                const track = makeTrack(p.tracks, instrument(t), t.name + ' 2')
                add({
                  ...track,
                  notes: t.notes.map((n) => ({ ...copyNote(n), channel: track.channel })),
                })
              }}
            >
              복제
            </Btn>
            <Btn
              icon={Split}
              label="채널별 분리"
              click={() => {
                const next = splitChannels(p, t)
                if (next === p) notify('채널이 하나뿐입니다.')
                else {
                  commit(next)
                  close()
                }
              }}
            >
              채널 분리
            </Btn>
            <Btn
              icon={Layers}
              label="트랙 합치기"
              disabled={p.tracks.length === 1}
              click={() => open('merge')}
            >
              합치기
            </Btn>
            <Btn
              icon={Trash2}
              label="트랙 삭제"
              disabled={p.tracks.length === 1}
              click={() => {
                const tracks = p.tracks.filter((a) => a !== t)
                commit({ ...p, tracks })
                choose(tracks[0])
                close()
              }}
            >
              삭제
            </Btn>
          </div>
        </>
      )}
    </>
  )
}
