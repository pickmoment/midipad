import { onNote } from '@/features/editor/commands'
import { useEditor, setHeld } from '@/stores/editor'
import { useSettings, stepTicks } from '@/stores/settings'
import { useProject, activeTrack } from '@/stores/project'
import { usePlayback, showKeyboard, cursor } from '@/stores/playback'
import Keyboard from './Keyboard'
export default function KeyboardPanel() {
  const t = useProject(activeTrack)
  const keyboard = useEditor((s) => s.keyboard)
  const recording = usePlayback((s) => s.recording)
  const ppq = useProject((s) => s.project.ppq)
  const division = useSettings((s) => s.division)
  const step = stepTicks(ppq, division)
  return (
    keyboard && (
      <Keyboard
        track={t}
        step={step}
        recording={recording}
        tick={cursor}
        onNote={onNote}
        onHeld={setHeld}
        onClose={() => {
          showKeyboard(false)
        }}
      />
    )
  )
}
