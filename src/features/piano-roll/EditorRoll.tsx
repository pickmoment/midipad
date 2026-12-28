import { useState } from 'react'
import { patch } from '@/features/project/session'
import { useEditor, setEditor, setZoom } from '@/stores/editor'
import { useSettings, stepTicks } from '@/stores/settings'
import { useProject, activeTrack, select } from '@/stores/project'
import { usePlayback, open, seek } from '@/stores/playback'
import Roll from './PianoRoll'
export default function EditorRoll() {
  const [offset, setOffset] = useState(0)
  const p = useProject((s) => s.project)
  const t = useProject(activeTrack)
  const sel = useProject((s) => s.selection)
  const division = useSettings((s) => s.division)
  const step = stepTicks(p.ppq, division)
  const tool = useEditor((s) => s.tool)
  const zoom = useEditor((s) => s.zoom)
  const snapping = useSettings((s) => s.snapping)
  const root = useSettings((s) => s.root)
  const mode = useSettings((s) => s.mode)
  const scale = useSettings((s) => s.scale)
  const ghost = useSettings((s) => s.ghost)
  const velocity = useSettings((s) => s.velocity)
  const playing = usePlayback((s) => s.playing)
  const liveKeys = useEditor((s) => s.liveKeys)

  return (
    <Roll
      key={t.id}
      offset={offset}
      setOffset={setOffset}
      p={p}
      t={t}
      sel={sel}
      select={select}
      commit={(notes) => {
        patch({ notes })
        const ids = new Set(notes.map((n) => n.id))
        select((prev) => new Set([...prev].filter((id) => ids.has(id))))
      }}

      seek={seek}
      tool={tool}
      zoom={zoom}
      setZoom={setZoom}
      step={step}
      snapping={snapping}
      scale={scale}
      root={root}
      mode={mode}
      ghost={ghost}
      velocity={velocity}
      playing={playing}
      held={liveKeys}
      inspect={(n) => {
        setEditor({ note: n })
        open('note')
      }}
    />
  )
}
