import { type CSSProperties } from 'react'
import { Plus, ChevronDown, Ellipsis, Layers } from 'lucide-react'
import { instrument, titleFor } from '@/core/project'
import { Btn, Level } from '@/shared/controls'
import { patch } from '@/features/project/session'
import { choose } from '@/features/editor/commands'
import { iconOf, TrackIcon } from '@/features/tracks/icon'
import { setEditor } from '@/stores/editor'
import { useProject, activeTrack } from '@/stores/project'
import { open } from '@/stores/playback'

export default function TrackPanel() {
  const t = useProject(activeTrack)
  const p = useProject((s) => s.project)

  return (
    <>
      <div className="scrim" onClick={() => setEditor({ panel: false })} />
      <aside style={{ '--track': t.color } as CSSProperties}>
        <div className="tracksTitle">
          <Layers size={17} />
          Tracks <small>{p.tracks.length}</small>
          <Btn icon={Plus} label="트랙 추가" click={() => open('add')} />
        </div>
        <div className="trackList">
          {p.tracks.map((track) => {
            const Icon = iconOf(track)
            return (
              <div
                key={track.id}
                className={'track' + (track.id === t.id ? ' selected' : '')}
                style={{ '--track': track.color } as CSSProperties}
              >
                <button
                  className="trackName"
                  aria-pressed={track.id === t.id}
                  title={track.name}
                  onClick={() => choose(track)}
                  onDoubleClick={() => open('track')}
                >
                  <span className="instrument">
                    <Icon size={19} />
                  </span>
                  <span>
                    <b>{track.name}</b>
                    <small>{titleFor(instrument(track))}</small>
                  </span>
                </button>
                <button
                  className={'mute' + (track.muted ? ' light' : '')}
                  title={track.name + ' 음소거'}
                  onClick={() => patch({ muted: !track.muted }, track)}
                >
                  M
                </button>
                <button
                  className={'solo' + (track.solo ? ' light' : '')}
                  title={track.name + ' 솔로'}
                  onClick={() => patch({ solo: !track.solo }, track)}
                >
                  S
                </button>
              </div>
            )
          })}
          <button className="newtrack" onClick={() => open('add')}>
            <Plus size={15} />
            트랙 추가
          </button>
        </div>
        <div className="inspector">
          <div className="inspectTitle">
            <TrackIcon track={t} />
            <b>{t.name}</b>
            <Btn icon={Ellipsis} label="트랙 설정" click={() => open('track')} />
          </div>
          <button className="instSelect" onClick={() => open('track')}>
            {titleFor(instrument(t))}
            <ChevronDown size={15} />
          </button>
          <Level
            key={t.id}
            label="트랙 볼륨"
            value={t.volume ?? 1}
            change={(v) => patch({ volume: v })}
          />
        </div>
      </aside>
    </>
  )
}
