import { useEffect, useMemo, useRef, useState } from 'react'
import { audio } from '@/core/audio/player'
import { barTicks, clamp, type Section } from '@/core/model'
import { chordRange, sectionBars } from '@/core/sections'
import { arrangeProject, melodySource, previewProject } from '@/core/music/arrangement'
import type { Part } from '@/core/music/backing'
import {
  nextChords,
  suggestProgression,
  voiceProgression,
  type Flavor,
  type Mode,
} from '@/core/music/harmony'
import { makeTrack } from '@/core/project'
import { commit } from '@/features/project/session'
import { close, notify, reportError } from '@/stores/editor'
import { cursor, tick } from '@/stores/playback'
import { activeTrack, useProject } from '@/stores/project'
import { useSettings } from '@/stores/settings'

type Options = {
  root: number
  mode: Mode
  flavor: Flavor
  source: 'selection' | 'track' | 'none'
  bars: number
  progression: string
  parts: Part[]
  smooth: boolean
  density: number
  swing: number
}

const swings = { pop: 0, ballad: 0, jazz: 85, lofi: 58, bossa: 0, house: 0, citypop: 12, cinematic: 0 }
const splitChords = (text: string) => text.split(/[\s|,]+/).filter(Boolean)

export function useArranger(section?: Section) {
  const project = useProject((s) => s.project)
  const track = useProject(activeTrack)
  const selection = useProject((s) => s.selection)
  const bar = barTicks(project)
  const [position] = useState(cursor)
  const sources = useMemo(
    () => melodySource(track, selection, position, bar, section),
    [track, selection, position, bar, section],
  )
  const hasSelection = sources.selection.length > 0
  const hasTrack = sources.track.length > 0
  const saved = section?.arrangement
  const [options, setOptions] = useState<Omit<Options, 'progression'>>(() => ({
    root: saved?.root ?? useSettings.getState().root,
    mode: saved?.mode ?? useSettings.getState().mode,
    flavor: saved?.flavor ?? 'pop',
    source:
      section && track.generated?.source === 'arranger'
        ? 'none'
        : hasSelection
          ? 'selection'
          : hasTrack
            ? 'track'
            : 'none',
    bars: section ? sectionBars(project, section) : hasSelection ? sources.selectedBars : 4,
    parts: saved?.parts ?? ['keys', 'bass', 'drums'],
    smooth: saved?.smooth ?? true,
    density: saved?.density ?? 60,
    swing: saved?.swing ?? 0,
  }))
  const [manual, setManual] = useState<string | null>(() =>
    saved ? chordRange(saved.symbols, options.bars).join(' | ') : null,
  )
  const [version, setVersion] = useState(0)
  const [variation, setVariation] = useState(saved?.variation ?? 0)
  const [activeBar, setActiveBar] = useState(-1)
  const chordVoices = useRef<(() => void)[]>([])
  const { root, mode, source, flavor, bars, smooth, density, swing, parts } = options
  const startIndex = section
    ? Math.floor(section.start / bar)
    : source === 'selection'
      ? sources.selectedBar
      : sources.cursorBar
  const start = section?.start ?? Math.round(startIndex * bar)
  const melody = sources[source]
  const progression = useMemo(
    () =>
      manual ?? suggestProgression(root, mode, flavor, bars, version, melody, start, bar).join(' | '),
    [manual, root, mode, flavor, bars, version, melody, start, bar],
  )
  const symbols = useMemo(() => splitChords(progression), [progression])
  const { arrangement, error } = useMemo(() => {
    try {
      return {
        arrangement: arrangeProject(
          project,
          {
            root,
            mode,
            symbols,
            start,
            flavor,
            parts,
            smooth,
            density,
            swing,
            variation,
          },
          section,
        ),
        error: '',
      }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [project, section, root, mode, symbols, start, flavor, parts, smooth, density, swing, variation])
  const suggestions = useMemo(() => {
    if (symbols.length >= (section ? Math.min(64, bars) : 64)) return []
    try {
      return nextChords(symbols, root, mode)
    } catch {
      return []
    }
  }, [symbols, root, mode, section, bars])

  function stopSound() {
    audio.stop()
    for (const release of chordVoices.current) release()
    chordVoices.current = []
  }
  useEffect(() => stopSound, [])
  function stop() {
    stopSound()
    setActiveBar(-1)
  }
  function change({ progression: text, ...patch }: Partial<Options>) {
    stop()
    if (patch.flavor) patch.swing = swings[patch.flavor]
    if (text !== undefined) {
      setManual(text)
      if (!section) patch.bars = clamp(splitChords(text).length || bars, 1, 64)
    } else if (patch.bars !== undefined) {
      patch.bars = clamp(Math.round(patch.bars) || 1, 1, 64)
      if (manual !== null && symbols.length) {
        setManual(chordRange(symbols, patch.bars).join(' | '))
      } else setManual(null)
    } else if (!section && patch.source === 'selection' && manual === null) {
      patch.bars = sources.selectedBars
    }
    setOptions({ ...options, ...patch })
  }
  function recommend() {
    stop()
    setManual(null)
    // Several patterns can resolve to the same chords over a strong melody.
    for (let i = 1; i <= 4; i++) {
      const candidate = suggestProgression(root, mode, flavor, bars, version + i, melody, start, bar)
      if (candidate.join(' ') !== symbols.join(' ')) {
        setVersion(version + i)
        return
      }
    }
    notify('같은 코드가 추천됐어요. 장르나 조성을 바꿔 보세요.')
  }
  function vary() {
    stop()
    setVariation(variation + 1)
  }
  function listen() {
    if (activeBar >= 0 || !arrangement) return stop()
    stopSound()
    try {
      const preview = previewProject(project, track, melody, arrangement.tracks)
      audio.play(
        preview,
        start,
        arrangement.end,
        false,
        false,
        (at) => setActiveBar(clamp(Math.floor((at - start) / bar), 0, symbols.length - 1)),
        () => setActiveBar(-1),
      )
    } catch (e) {
      stop()
      reportError(e)
    }
  }
  function hearChord(symbol: string, index: number) {
    stop()
    try {
      const pitches = arrangement?.voicings[index] ?? voiceProgression([symbol], smooth)[0]
      const piano = makeTrack([], 0)
      for (const pitch of pitches) chordVoices.current.push(audio.preview(piano, pitch, 78, 0.75))
    } catch (e) {
      reportError(e)
    }
  }
  function apply() {
    if (!arrangement) return
    stop()
    const { result, tracks } = arrangement
    commit(result.project)
    if (!section || track.generated?.source === 'arranger')
      useProject.setState({ trackId: result.trackId, selection: result.selection })
    else if (selection.size) {
      const kept = new Set<string>()
      for (const t of result.project.tracks)
        for (const n of t.notes) if (selection.has(n.id)) kept.add(n.id)
      useProject.setState({ selection: kept })
    }
    tick(start)
    close()
    const hint = project.tracks.some((t) => t.solo)
      ? '반주를 들으려면 솔로를 해제하세요.'
      : 'Ctrl Z로 취소할 수 있어요.'
    notify(
      section
        ? `‘${section.name}’에 반주를 적용했어요. ${hint}`
        : `반주 ${tracks.length}개 트랙을 추가했어요. ${hint}`,
    )
  }
  return {
    ...options,
    section,
    progression,
    locked: manual !== null,
    toggleLock() {
      stop()
      setManual(manual === null ? progression : null)
    },
    symbols,
    suggestions,
    hasTrack,
    hasSelection,
    trackName: track.name,
    startBar: startIndex + 1,
    variation,
    playing: activeBar >= 0,
    activeBar,
    error,
    tracks: arrangement?.tracks ?? [],
    start,
    barTicks: bar,
    change,
    recommend,
    vary,
    listen,
    hearChord,
    apply,
  }
}
