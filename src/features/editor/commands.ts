import { MAX_NOTES, clamp, type Note, type Track } from '@/core/model'
import { editNotes, type EditAction } from '@/core/editor/edits'
import { copyNote, makeTrack, instrument, patchTrack, transform } from '@/core/project'
import { activeTrack, select, useProject } from '@/stores/project'
import { close, notify, setEditor } from '@/stores/editor'
import { cursor, tick, pause, usePlayback } from '@/stores/playback'
import { useSettings, stepTicks } from '@/stores/settings'
import { commit, patch } from '../project/session'
import { activeSection, sectionNotes } from '@/features/sections/state'

let clipboard: { track: Track; notes: Note[]; ppq: number }[] = []
function context() {
  const state = useProject.getState()
  return { p: state.project, sel: state.selection, t: activeTrack(state) }
}
export function choose(track: Track) {
  useProject.setState({ trackId: track.id })
  select(new Set())
  if (matchMedia('(max-width: 820px)').matches) setEditor({ panel: false })
}
export function add(track: Track) {
  const { p } = context()
  commit({ ...p, tracks: [...p.tracks, track] })
  choose(track)
  close()
}
export function insert(notes: Note[], replace = false) {
  const { t, sel } = context()
  const items = notes.map((n) => ({ ...n, channel: n.channel ?? t.channel, sourceOrder: undefined }))
  patch({ notes: [...t.notes.filter((n) => !replace || !sel.has(n.id)), ...items] })
  select(new Set(items.map((n) => n.id)))
}
export function onNote(n: Note, advance: boolean) {
  const section = activeSection()
  if (section) {
    if (advance && n.start === section.end) n = { ...n, start: section.start }
    if (n.start < section.start || n.start >= section.end) return
    n = { ...n, duration: Math.min(n.duration, section.end - n.start) }
  }
  const { p: song, t } = context(),
    track = song.tracks.find((a) => a.id === t.id)
  if (!track) return
  commit(patchTrack(song, t.id, { notes: [...track.notes, { ...n, channel: t.channel }] }), true)
  if (advance) {
    if (usePlayback.getState().playing) pause()
    const next = n.start + n.duration
    tick(section && next >= section.end ? section.start : next)
  }
}
export function apply(action: EditAction, amount?: number) {
  const { p, t, sel } = context()
  const step = stepTicks(p.ppq, useSettings.getState().division)
  const total = p.tracks.reduce((sum, tr) => sum + tr.notes.length, 0)
  const section = activeSection()
  const ids = sel.size ? sel : new Set(sectionNotes(t.notes, section).map((n) => n.id))
  if (section && !ids.size) return notify('이 구간의 현재 트랙에는 노트가 없습니다.')
  if (action === 'repeat' && ids.size * (amount ?? 1) + total > MAX_NOTES) {
    notify('반복 후 노트 수가 20만 개를 넘습니다.')
    return
  }
  const changed = new Set<string>()
  const tracks = p.tracks.map((track) => {
    const group = track.notes.filter((n) => ids.has(n.id))
    if (!group.length) return track
    const edited = editNotes(
      group.map((n) => (n.channel == null ? { ...n, channel: track.channel } : n)),
      action,
      step,
      amount,
    )
    for (const n of edited) if (action !== 'repeat' || !ids.has(n.id)) changed.add(n.id)
    return { ...track, notes: [...track.notes.filter((n) => !ids.has(n.id)), ...edited] }
  })
  commit({ ...p, tracks })
  select(changed)
  close()
}
export function remove() {
  const { sel, p } = context()
  if (sel.size) {
    commit(transform(p, sel, () => null))
    select(new Set())
  }
}
export function duplicate() {
  if (useProject.getState().selection.size) apply('repeat', 1)
}
export function copySelection(cut: boolean) {
  const { p, sel } = context()
  if (!sel.size) return
  clipboard = p.tracks
    .map((track) => ({ track, notes: track.notes.filter((n) => sel.has(n.id)), ppq: p.ppq }))
    .filter((group) => group.notes.length)
  if (cut) remove()
  notify(sel.size + '개 노트 ' + (cut ? '잘라냄' : '복사됨'))
}
export function paste() {
  const { p, t } = context()
  const at = cursor()
  const groups = clipboard
  if (!groups.length) return
  const tracks = p.tracks.slice(),
    ids = new Set<string>()
  const first = groups.reduce((s, g) => g.notes.reduce((m, n) => Math.min(m, n.start), s), Infinity)
  for (const { track, notes, ppq } of groups) {
    let i = tracks.findIndex((a) => a.id === (groups.length === 1 ? t.id : track.id))
    if (i === -1) i = tracks.push(makeTrack(tracks, instrument(track), track.name)) - 1
    const target = tracks[i]
    const copies = notes.map((n) => {
      const item = copyNote(n)
      ids.add(item.id)
      return {
        ...item,
        channel: target.id === track.id ? n.channel : target.channel,
        start: Math.round(at + ((n.start - first) * p.ppq) / ppq),
        duration: Math.max(1, Math.round((n.duration * p.ppq) / ppq)),
      }
    })
    tracks[i] = { ...target, notes: [...target.notes, ...copies] }
  }
  commit({ ...p, tracks })
  select(ids)
}
export function command(q: string) {
  const { p } = context()
  const [name, arg] = q.toLowerCase().trim().split(/\s+/)
  const n = Number(arg)
  if (!isFinite(n)) return false
  if (name === 'bpm') commit({ ...p, bpm: clamp(n, 20, 400) })
  else if (name === 'transpose') apply('transpose', clamp(n, -127, 127))
  else if (name === 'velocity') apply('velocity', n)
  else if (name === 'repeat') apply('repeat', clamp(n, 1, 32))
  else return false
  close()
  return true
}
