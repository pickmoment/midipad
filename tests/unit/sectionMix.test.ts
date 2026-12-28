import assert from 'node:assert/strict'
import test from 'node:test'
import { makeScore } from '@/core/audio/score'
import { blank, makeTrack } from '@/core/project'
import { replaceSections, extractSection } from '@/core/sections'
import { barTicks } from '@/core/model'
import { drumPattern, fillDrums } from '@/core/music/patterns'

test('section drum fill preserves leading rests and stops on a fractional boundary', () => {
  const hits = drumPattern('Pop', 480, 1920).filter((n) => n.start !== 1920)
  const result = fillDrums(hits, 1920, 6720, 1920, true)
  assert.equal(result.filter((n) => n.start < 3840).length, hits.length)
  assert.equal(result.filter((n) => n.start === 3840).length, 0)
  assert.deepEqual(
    result.slice(-4).map((n) => n.pitch),
    [38, 38, 47, 45],
  )
  assert(result.every((n) => n.start >= 1920 && n.start + n.duration <= 6720))
  assert.equal(new Set(result.map((n) => n.id)).size, result.length)
})

test('held notes follow section gains and silence without retriggering, including after seeking', () => {
  const p = blank()
  const bar = barTicks(p)
  const track = p.tracks[0]
  track.volume = 0.8
  track.notes.push({ id: 'held', pitch: 64, velocity: 100, start: 0, duration: bar * 4 })
  const song = replaceSections(p, [
    { name: 'A', id: 'a', start: bar, end: bar * 2, mix: { [track.id]: { volume: 1, muted: true } } },
    {
      name: 'B',
      id: 'b',
      start: bar * 2,
      end: bar * 3,
      mix: { [track.id]: { volume: 0.5, muted: false } },
    },
  ])
  const notes = makeScore(song, 0, 4 * bar)
  assert.equal(notes.length, 1)
  assert.equal(notes[0].level, 0.8)
  assert.deepEqual(notes[0].levels, [
    { time: 2, value: 0 },
    { time: 4, value: 0.4 },
    { time: 6, value: 0.8 },
  ])
  assert.deepEqual(makeScore(song, bar, 2 * bar), [])
  assert.equal(makeScore(song, 2 * bar, 3 * bar)[0].level, 0.4)
  assert.equal(makeScore(extractSection(song, 'b'), 0, bar)[0].level, 0.4)
  assert.deepEqual(makeScore({ ...song, tracks: [{ ...track, muted: true }] }, 0, 4 * bar), [])
  assert.deepEqual(
    makeScore({ ...song, tracks: [track, { ...makeTrack([track], 33), solo: true }] }, 0, 4 * bar),
    [],
  )
})

test('normal projects do not add section automation', () => {
  const p = blank()
  p.tracks[0].notes.push({ id: 'test', pitch: 60, start: 0, duration: 480, velocity: 100 })
  const [cue] = makeScore(p, 0, 1920)
  assert.equal(cue.level, 1)
  assert.equal(cue.levels, undefined)
})
