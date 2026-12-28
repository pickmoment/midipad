import { useProject } from '@/stores/project'
import { useEffect, useState } from 'react'
import { FileMusic } from 'lucide-react'
import { audio } from '@/core/audio/player'
import { useAutosave } from '@/features/project/session'
import { audioFormats, input, load } from '@/features/project/files'
import { useShortcuts } from '@/features/editor/useShortcuts'
import { useEditor } from '@/stores/editor'
import { useSettings } from '@/stores/settings'

import './app.css'
import Header from '@/features/transport/Header'
import StatusBar from '@/features/transport/StatusBar'
import TrackPanel from '@/features/tracks/TrackPanel'
import Toolbar from '@/features/editor/Toolbar'
import { useSections } from '@/features/sections/state'
import { SectionPanel } from '@/features/sections/SectionPanel'
import EditorRoll from '@/features/piano-roll/EditorRoll'
import KeyboardPanel from '@/features/keyboard/KeyboardPanel'
import Dialogs from './Dialogs'
export default function App() {
  const [drag, setDrag] = useState(false)
  const projectKey = useProject((s) => s.project.tracks[0].id)
  const panel = useEditor((s) => s.panel)
  const expanded = useSections((s) => s.expanded)
  const master = useSettings((s) => s.master)
  useEffect(() => {
    audio.setVolume(master)
  }, [master])
  useEffect(() => () => audio.stop(), [])
  useShortcuts()
  useAutosave()
  return (
    <main
      className="app"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        if (useEditor.getState().dialog === 'transcribe') return
        setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (useEditor.getState().dialog === 'transcribe') return
        const f = e.dataTransfer.files[0]
        if (f) load(f)
      }}
    >
      <input
        type="file"
        hidden
        ref={input}
        accept={'.mid,.midi,.midipad,.txt,audio/midi,' + audioFormats}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) load(f)
          e.target.value = ''
        }}
      />
      <Header />
      <div className="workspace">
        {panel && <TrackPanel />}
        <section className="editor">
          <Toolbar />
          {expanded && <SectionPanel />}
          <EditorRoll key={projectKey} />
        </section>
      </div>
      <KeyboardPanel />
      <StatusBar />
      {drag && (
        <div className="drop">
          <FileMusic size={40} />
          MIDI, 오디오, MidiPad 또는 텍스트 파일을 놓으세요
        </div>
      )}
      <Dialogs />
    </main>
  )
}
