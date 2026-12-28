import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, ListMusic, Piano, Unplug, Usb, X } from 'lucide-react'
import { audio } from '@/core/audio/player'
import { clamp, pitchName, uid, type Note, type Track } from '@/core/model'
import styles from './Keyboard.module.css'

type Props = {
  track: Track
  step: number
  recording: boolean
  tick: () => number
  onNote: (note: Note, advance: boolean) => void
  onHeld?: (held: Set<number>) => void
  onClose: () => void
}
type Press = {
  note: Note
  recording: boolean
  trackId: string
  release: () => void
}
const labels = "AWSEDFTGYHUJKOLP;'"
const codes = Array.from(labels, (c) => (c === ';' ? 'Semicolon' : c === "'" ? 'Quote' : 'Key' + c))
const white = [0, 2, 4, 5, 7, 9, 11]

function layout(count: number, base: number) {
  // Keep the computer keyboard octave visible, with extra keys on wide screens.
  const first = clamp((base / 12) * 7 - Math.floor((count - 8) / 14) * 7, 0, 75 - count)
  const keys = []
  for (let i = 0; i < count; i++) {
    const index = first + i
    const pitch = Math.floor(index / 7) * 12 + white[index % 7]
    keys.push({ pitch, black: false, x: i })
    if (i + 1 < count && !white.includes((pitch % 12) + 1) && pitch % 12 !== 11) {
      keys.push({ pitch: pitch + 1, black: true, x: i + 0.68 })
    }
  }
  return keys
}

export default function Keyboard(props: Props) {
  const { track, recording } = props
  const [base, setBase] = useState(track.channel === 9 ? 36 : 60)
  const [stepMode, setStepMode] = useState(false)
  const [count, setCount] = useState(28)
  const [pressed, setPressed] = useState<number[]>([])
  const [access, setAccess] = useState<MIDIAccess>()
  const [devices, setDevices] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const keys = useRef<HTMLDivElement>(null)
  const held = useRef(new Map<string, Press>())
  const current = useRef({ props, base, stepMode })
  const octave = (delta: number) => setBase((n) => clamp(n + delta * 12, 0, 108))
  const sync = () => {
    const pitches = Array.from(held.current.values(), (p) => p.note.pitch)
    setPressed(pitches)
    current.current.props.onHeld?.(new Set(pitches))
  }

  function up(id: string) {
    const press = held.current.get(id)
    if (!press) return
    held.current.delete(id)
    press.release()
    sync()
    const { track, tick, onNote } = current.current.props
    if (press.recording && track.id === press.trackId) {
      const elapsed = Math.round(tick()) - press.note.start
      onNote({ ...press.note, duration: elapsed > 0 ? elapsed : press.note.duration }, false)
    }
  }

  function flush(prefix = '') {
    for (const id of held.current.keys()) if (id.startsWith(prefix)) up(id)
  }

  function down(id: string, pitch: number, velocity = 96) {
    const {
      props: { track, step, tick, recording, onNote },
      stepMode,
    } = current.current
    up(id)
    const note = {
      id: uid(),
      start: Math.max(0, Math.round(tick())),
      duration: Math.max(1, Math.round(step)),
      pitch,
      velocity,
      channel: track.channel,
    }
    const release = audio.preview(track, pitch, velocity, 60)
    held.current.set(id, { note, recording, trackId: track.id, release })
    sync()
    if (stepMode && !recording) onNote(note, true)
  }

  useLayoutEffect(() => {
    current.current = { props, base, stepMode }
  })

  useLayoutEffect(() => {
    const element = keys.current!
    const observer = new ResizeObserver(([entry]) => {
      setCount(clamp(Math.floor(entry.contentRect.width / 32), 8, 52))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!recording) flush()
  }, [recording, track.id])

  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || e.isComposing) return
      if (
        e.target instanceof Element &&
        e.target.closest('input,textarea,select,[contenteditable=true]')
      )
        return
      if (document.querySelector('dialog[open],[role=dialog],.modal')) return
      const index = codes.indexOf(e.code)
      if (index < 0 && e.code !== 'KeyZ' && e.code !== 'KeyX') return
      e.preventDefault()
      if (e.repeat) return
      if (index < 0) octave(e.code === 'KeyZ' ? -1 : 1)
      else down(e.code, current.current.base + index)
    }
    const keyup = (e: KeyboardEvent) => up(e.code)
    const blur = () => flush()
    window.addEventListener('keydown', keydown, true)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', keydown, true)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', blur)
      flush()
    }
  }, [])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 3500)
    return () => clearTimeout(timer)
  }, [message])

  async function toggleMidi() {
    if (access) {
      setAccess(undefined)
      setDevices([])
      return
    }
    try {
      // Unlock the audio graph during a user gesture before hardware events arrive.
      audio.preview(track, base, 0, 0.01)
      setAccess(await navigator.requestMIDIAccess())
    } catch {
      setMessage('MIDI 입력을 사용하려면 브라우저에서 접근을 허용해 주세요.')
    }
  }

  useEffect(() => {
    if (!access) return
    const inputs = new Set<MIDIInput>()
    function receive(this: MIDIInput, event: MIDIMessageEvent) {
      if (!event.data || event.data.length < 3) return
      const [status, pitch, velocity] = event.data
      const kind = status & 0xf0
      const id = 'midi:' + this.id + ':' + (status & 15) + ':' + pitch
      if (kind === 0x90 && velocity > 0) down(id, pitch, velocity)
      else if (kind === 0x80 || kind === 0x90) up(id)
    }
    const update = () => {
      for (const input of inputs) {
        if (!access.inputs.has(input.id)) {
          input.removeEventListener('midimessage', receive)
          inputs.delete(input)
          flush('midi:' + input.id + ':')
        }
      }
      access.inputs.forEach((input) => {
        input.addEventListener('midimessage', receive)
        inputs.add(input)
      })
      setDevices(Array.from(inputs, (input) => input.name || 'MIDI'))
    }
    update()
    access.addEventListener('statechange', update)
    return () => {
      access.removeEventListener('statechange', update)
      for (const input of inputs) {
        input.removeEventListener('midimessage', receive)
        void input.close()
      }
      flush('midi:')
    }
  }, [access])

  function touch(e: PointerEvent<HTMLDivElement>) {
    const id = 'pointer:' + e.pointerId
    if (e.type === 'pointerdown') {
      if (e.button !== 0) return
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
    } else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const key = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-piano-key]')
    if (!key) return up(id)
    const pitch = Number(key.dataset.pianoKey)
    if (held.current.get(id)?.note.pitch !== pitch) down(id, pitch)
  }
  const release = (e: PointerEvent) => up('pointer:' + e.pointerId)
  const midiStatus = access
    ? devices.length
      ? devices.join(', ') + ' · 연결 해제'
      : 'MIDI 장치 대기 중 · 연결 해제'
    : '외부 MIDI 건반 연결'
  return (
    <section className={styles.root} aria-label="가상 피아노">
      <div className={styles.tools}>
        <div className={styles.octave}>
          <Piano size={16} />
          <button
            title="한 옥타브 아래 (Z)"
            aria-label="옥타브 내리기"
            onClick={() => octave(-1)}
            disabled={base === 0}
          >
            <ChevronLeft size={14} />
          </button>
          <span>{pitchName(base)}</span>
          <button
            title="한 옥타브 위 (X)"
            aria-label="옥타브 올리기"
            onClick={() => octave(1)}
            disabled={base === 108}
          >
            <ChevronRight size={14} />
          </button>
        </div>
        <div className={styles.modes}>
          <button
            onClick={() => setStepMode(!stepMode)}
            disabled={recording}
            aria-pressed={stepMode && !recording}
            title="한 음씩 입력하고 그리드 간격만큼 이동"
          >
            <ListMusic size={14} />
            {recording ? '녹음 중' : '스텝'}
          </button>
          {typeof navigator.requestMIDIAccess === 'function' && (
            <button
              onClick={toggleMidi}
              title={midiStatus}
              aria-label={midiStatus}
              aria-pressed={!!access}
            >
              {access ? <Unplug size={13} /> : <Usb size={13} />}
              {access && !devices.length ? '대기' : 'MIDI'}
            </button>
          )}
        </div>
      </div>
      <div
        className={styles.board}
        ref={keys}
        onPointerDown={touch}
        onPointerMove={touch}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        {layout(count, base).map(({ pitch, black, x }) => (
          <button
            key={pitch}
            data-piano-key={pitch}
            aria-label={pitchName(pitch)}
            className={black ? styles.black : styles.white}
            aria-pressed={pressed.includes(pitch)}
            style={{ left: (x * 100) / count + '%', width: ((black ? 0.64 : 1) * 100) / count + '%' }}
            onClick={(e) => {
              if (e.detail !== 0) return
              const id = 'accessible:' + pitch
              down(id, pitch)
              setTimeout(() => up(id), 250)
            }}
          >
            {!black && pitch % 12 === 0 && <small>{pitchName(pitch)}</small>}
            {labels[pitch - base]}
          </button>
        ))}
      </div>
      <button className={styles.close} onClick={props.onClose} title="건반 닫기" aria-label="건반 닫기">
        <X size={15} />
      </button>
      {message && (
        <div className={styles.message} role="status">
          {message}
        </div>
      )}
    </section>
  )
}
