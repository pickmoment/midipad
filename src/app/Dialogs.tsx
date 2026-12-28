import { useMemo, lazy, Suspense, type ComponentType } from 'react'
import { Modal } from '@/shared/controls'
import { commit } from '@/features/project/session'
import { insert } from '@/features/editor/commands'
import { useEditor, close, titles, type Dialog } from '@/stores/editor'
import { useSettings, stepTicks } from '@/stores/settings'
import { useProject, activeTrack } from '@/stores/project'
import { cursor } from '@/stores/playback'
import { useActiveSection } from '@/features/sections/state'

const Composer = lazy(() => import('@/features/composer/Composer'))
const Arranger = lazy(() => import('@/features/arranger/Arranger'))
const AiComposer = lazy(() => import('@/features/ai/AiComposer'))
const Transcribe = lazy(() => import('@/features/transcription/Transcribe'))
const Events = lazy(() => import('@/features/events/Events'))
const ProjectDialogs = lazy(() => import('@/features/project/ProjectDialogs'))
const TrackDialogs = lazy(() => import('@/features/tracks/TrackDialogs'))
const SettingsDialogs = lazy(() => import('@/features/settings/SettingsDialogs'))
const EditorDialogs = lazy(() => import('@/features/editor/EditorDialogs'))
const SectionMixer = lazy(() => import('@/features/sections/SectionMixer'))

const panels = {
  ai: AiComposer,
  transcribe: Transcribe,
  composer: ComposerDialog,
  arranger: Arranger,
  events: EventsDialog,
  file: ProjectDialogs,
  export: ProjectDialogs,
  sectionMix: SectionMixer,
  track: TrackDialogs,
  add: TrackDialogs,
  merge: TrackDialogs,
  settings: SettingsDialogs,
  help: SettingsDialogs,
  more: SettingsDialogs,
  edit: EditorDialogs,
  note: EditorDialogs,
  grid: EditorDialogs,
  scale: EditorDialogs,
  tempo: EditorDialogs,
  commands: EditorDialogs,
} satisfies Record<Dialog, ComponentType>

function ComposerDialog() {
  const section = useActiveSection()
  const p = useProject((s) => s.project)
  const t = useProject(activeTrack)
  const sel = useProject((s) => s.selection)
  const selected = useMemo(() => t.notes.filter((n) => sel.has(n.id)), [t, sel])
  const root = useSettings((s) => s.root)
  const mode = useSettings((s) => s.mode)
  const division = useSettings((s) => s.division)
  const step = stepTicks(p.ppq, division)
  return (
    <Composer
      project={p}
      track={t}
      selected={selected}
      step={step}
      section={section}
      cursor={section?.start ?? Math.round(cursor())}
      root={root}
      mode={mode}
      onInsert={insert}
      onClose={close}
    />
  )
}

function EventsDialog() {
  const section = useActiveSection()
  const project = useProject((s) => s.project)
  const track = useProject(activeTrack)
  const position = Math.round(cursor())
  return (
    <Events
      track={track}
      project={project}
      cursor={section && position >= section.end ? section.start : position}
      onChange={commit}
    />
  )
}

export default function Dialogs() {
  const dialog = useEditor((s) => s.dialog)
  const message = useEditor((s) => s.message)
  const status = message && (
    <div role="status" className="toast">
      {message}
    </div>
  )
  if (!dialog) return status
  const Panel = panels[dialog]
  return (
    <Modal key={dialog} title={titles[dialog]} close={close}>
      <Suspense fallback={<p role="status">불러오는 중…</p>}>
        <Panel />
      </Suspense>
      {status}
    </Modal>
  )
}
