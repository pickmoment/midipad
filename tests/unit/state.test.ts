import assert from 'node:assert/strict'
import test from 'node:test'
import { blank } from '@/core/project'
import { indexPitches } from '@/core/editor/activePitches'
import { activeTrack, initialProject, pushProject, travel } from '@/stores/project'
import { cleanPreferences } from '@/stores/settings'

test('history restores a valid track, clears selection and drops redo after a new edit', () => {
  const original = blank()
  const replacement = blank()
  const state = pushProject(initialProject(original), replacement)
  state.trackId = replacement.tracks[0].id
  state.selection.add('selected')
  const undo = travel(state, false)
  assert.equal(undo.project, original)
  assert.equal(activeTrack(undo), original.tracks[0])
  assert.equal(undo.selection.size, 0)
  assert.equal(travel(undo, true).project, replacement)
  const edited = pushProject(undo, { ...original, bpm: 90 })
  assert.equal(travel(edited, true), edited)
  assert.equal(pushProject(edited, edited.project), edited)
})

test('history keeps the most recent 80 edits', () => {
  let state = initialProject(blank())
  for (let i = 1; i <= 100; i++) state = pushProject(state, { ...state.project, name: String(i) })
  assert.equal(state.past.length, 80)
  for (let i = 0; i < 80; i++) state = travel(state, false)
  assert.equal(state.project.name, '20')
  assert.equal(travel(state, false), state)
})

test('playing pitches survive overlaps and rewind without changing stable snapshots', () => {
  const at = indexPitches([
    { id: 'b', pitch: 60, start: 10, duration: 20, velocity: 80 },
    { id: 'a', pitch: 60, start: 0, duration: 20, velocity: 90 },
    { id: 'c', pitch: 64, start: 25, duration: 15, velocity: 100 },
  ])
  const initial = at(0)
  assert.equal(at(10), initial)
  assert.equal(at(20), initial)
  assert.deepEqual(at(25), new Set([60, 64]))
  assert.deepEqual(at(30), new Set([64]))
  assert.equal(at(40).size, 0)
  assert.deepEqual(at(12), new Set([60]))
  assert.deepEqual(initial, new Set([60]))
})

test('restore valid preferences and fall back per invalid field', () => {
  const defaults = cleanPreferences(null)
  assert.deepEqual(
    cleanPreferences({ division: 3, root: 12, master: Infinity, scale: 'true', mode: 'other' }),
    defaults,
  )
  const settings = { division: 12, root: 11, master: 0, mode: 'minor', ghost: false }
  assert.deepEqual(cleanPreferences(settings), { ...defaults, ...settings })
})
