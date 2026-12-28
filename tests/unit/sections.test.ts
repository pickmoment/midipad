import assert from 'node:assert/strict'
import test from 'node:test'
import { generatedSignature } from '@/core/ai/generated'
import { barTicks, type Note, type Project, type Section } from '@/core/model'
import { blank, endTick, makeTrack, scoreEnd } from '@/core/project'
import { checkedProject, openFile } from '@/core/projectFile'
import {
  addSection,
  deleteSectionTime,
  duplicateSection,
  extractSection,
  mergeSections,
  moveSection,
  removeSection,
  replaceSections,
  sectionAt,
  splitSection,
  updateSection,
} from '@/core/sections'

const bar = barTicks(blank())
const a = { id: 'a', name: '도입', start: 0, end: bar }
const b = { id: 'b', name: '후렴', start: 2 * bar, end: 4 * bar }
function note(id: string, start: number, duration = 100): Note {
  return { id, start, duration, velocity: 80, pitch: 64 }
}
function bounds(p: Project) {
  return p.sections?.map((s) => [s.name, s.start / bar, s.end / bar])
}
function phrase() {
  const p = blank()
  p.tracks.push(makeTrack(p.tracks, -1))
  for (const t of p.tracks) {
    t.notes = [0, 1, 2, 4].map((i) => note(t.id + i, i * bar + 80))
  }
  return replaceSections({ ...p, minBars: 6 }, [b, a])
}

test('optional section labels support gaps, exclusive boundaries and silent endings', () => {
  const p = blank()
  assert.equal(checkedProject(p).sections, undefined)
  const next = addSection(addSection(p, b), a)
  assert.equal(sectionAt(next, 0)?.id, 'a')
  assert.equal(sectionAt(next, bar), undefined)
  assert.equal(sectionAt(next, 2 * bar)?.id, 'b')
  assert.equal(sectionAt(next, 4 * bar), undefined)
  assert.equal(endTick(next), 4 * bar)
  assert.equal(next.tracks, p.tracks)
  const renamed = updateSection(next, 'a', { name: ' A ', end: 2 * bar })
  assert.equal(sectionAt(renamed, 0)?.name, 'A')
  assert.equal(sectionAt(next, 0)?.name, '도입')
  const cleared = removeSection(removeSection(renamed, 'a'), 'b')
  assert.deepEqual(cleared, p)
  assert.throws(() => mergeSections(next, 'a'))
  const split = splitSection(next, 'b', 3 * bar, '후렴 2')
  assert.equal(split.tracks, next.tracks)
  assert.deepEqual(bounds(split), [
    ['도입', 0, 1],
    ['후렴', 2, 3],
    ['후렴 2', 3, 4],
  ])
  assert.deepEqual(mergeSections(split, 'b'), next)
})

test('fractional-bar repeats do not bake playback rounding into the timeline', () => {
  let p = addSection(blank(), { ...a, end: bar / 4 })
  for (let i = 1; i <= 8; i++) {
    assert.equal(scoreEnd(p), (i * bar) / 4)
    assert.equal(endTick(p), Math.ceil(i / 4) * bar)
    p = duplicateSection(p, 'a')
  }
})

test('split and merge partition chords and transfer only intact generated notes', () => {
  const p = addSection(blank(), {
    ...a,
    end: bar * 4,
    arrangement: {
      root: 0,
      mode: 'major',
      symbols: ['C', 'Am', 'F', 'G7'],
      flavor: 'pop',
      parts: ['bass'],
      density: 50,
      swing: 0,
      variation: 3,
      smooth: true,
    },
  })
  const t = p.tracks[0]
  t.generated = { source: 'arranger', part: 'bass' }
  t.notes = [note('unchanged', bar * 2), note('edited', bar * 3), note('held', bar, bar * 2)]
  for (const n of t.notes) n.generated = generatedSignature(n, p.sections![0])
  t.notes[1].pitch++
  const original = structuredClone(p)
  const split = splitSection(p, 'a', 2 * bar)
  const second = split.sections![1]
  assert.deepEqual(
    split.sections!.map((s) => s.arrangement!.symbols),
    [
      ['C', 'Am'],
      ['F', 'G7'],
    ],
  )
  const [unchanged, edited, held] = split.tracks[0].notes
  assert.equal(unchanged.generated, generatedSignature(unchanged, second))
  assert.notEqual(edited.generated, generatedSignature(edited, second))
  assert.notEqual(held.generated, generatedSignature(held, second))
  assert.deepEqual(mergeSections(split, 'a'), original)
  const half = splitSection(p, 'a', bar / 2)
  assert.deepEqual(mergeSections(half, 'a'), original)
  assert.deepEqual(p, original)
  t.notes[1].pitch--
  t.notes[1].start += bar / 2
  const resized = updateSection(p, 'a', { start: bar / 2 })
  const [intact, moved] = resized.tracks[0].notes
  assert.equal(intact.generated, generatedSignature(intact, resized.sections![0]))
  assert.notEqual(moved.generated, generatedSignature(moved, resized.sections![0]))
})

test('backup validates ids, ranges, arrangement, provenance and per-track mix', async () => {
  const p = phrase()
  const t = p.tracks[0]
  t.generated = { source: 'arranger', part: 'bass' }
  t.notes[0].generated = generatedSignature(t.notes[0], a)
  const next = updateSection(p, 'a', {
    mix: { [t.id]: { muted: true, volume: 0.75 } },
    arrangement: {
      root: 0,
      mode: 'major',
      symbols: ['C', 'G7'],
      flavor: 'pop',
      parts: ['bass'],
      density: 50,
      swing: 0,
      variation: 3,
      smooth: true,
    },
  })
  const file = new File([JSON.stringify(next)], 'song.midipad')
  const saved = await openFile(file)
  assert.deepEqual(saved.sections, next.sections)
  assert.deepEqual(saved.tracks[0].generated, t.generated)
  assert.equal(saved.tracks[0].notes[0].generated, t.notes[0].generated)
  for (const invalid of [
    { id: 'b' },
    { name: ' ' },
    { color: 'red' },
    { end: 2 * bar + 1 },
    { end: 0 },
    { start: -1 },
    { start: 0.5 },
    { end: Infinity },
    { arrangement: {} },
    { mix: { x: { muted: false, volume: 3 } } },
  ]) {
    const [first, last] = saved.sections!
    assert.throws(() =>
      checkedProject({ ...saved, sections: [{ ...first, ...invalid } as Section, last] }),
    )
  }
  assert.throws(() => checkedProject({ ...saved, sections: saved.sections!.toReversed() }))
  assert.throws(() => splitSection(next, 'a', bar))
  assert.throws(() => addSection(next, { ...a, id: 'other' }))
  assert.throws(() => moveSection(next, 'a', 2))
})

test('duplicate inserts the exact section length on every track including rests, with fresh ids', () => {
  const p = phrase()
  const generated = p.tracks[0].notes[2]
  generated.generated = generatedSignature(generated, b)
  const snapshot = structuredClone(p)
  const next = duplicateSection(p, 'b', '후렴 2')
  assert.deepEqual(bounds(next), [
    ['도입', 0, 1],
    ['후렴', 2, 4],
    ['후렴 2', 4, 6],
  ])
  assert.equal(next.minBars, 8)
  for (const track of next.tracks) {
    assert.deepEqual(
      track.notes.map((n) => (n.start - 80) / bar),
      [0, 1, 2, 4, 6],
    )
    assert.equal(new Set(track.notes.map((n) => n.id)).size, 5)
    assert.notEqual(track.notes[2].id, track.notes[3].id)
  }
  const copy = next.tracks[0].notes[3]
  assert.equal(copy.generated, generatedSignature(copy, next.sections![2]))
  assert.doesNotThrow(() => checkedProject(next))
  assert.deepEqual(p, snapshot)
  const silence = duplicateSection(addSection(blank(), b), 'b')
  assert.equal(endTick(silence), 6 * bar)
})

test('move shifts intervening notes and gaps, preserves total duration and track settings', () => {
  const p = phrase()
  const next = moveSection(p, 'b', 0)
  assert.deepEqual(bounds(next), [
    ['후렴', 0, 2],
    ['도입', 2, 3],
  ])
  assert.equal(endTick(next), endTick(p))
  for (const [i, track] of next.tracks.entries()) {
    assert.deepEqual(
      track.notes.map((n) => (n.start - 80) / bar),
      [0, 2, 3, 4],
    )
    assert.deepEqual(
      track.notes.map((n) => n.id),
      [2, 0, 1, 4].map((x) => p.tracks[i].id + x),
    )
  }
  const later = moveSection(p, 'a', 1)
  assert.deepEqual(bounds(later), [
    ['후렴', 1, 3],
    ['도입', 3, 4],
  ])
  assert.equal(later.tracks[1].channel, 9)
  assert.equal(moveSection(p, 'a', 0), p)
})

test('delete and extract clip sustained notes and skip drum tails, preserving a held note across a cut', () => {
  const p = phrase()
  p.tracks[0].notes = [
    note('spans', bar, 4 * bar),
    note('left', bar, 2 * bar),
    note('inside', 2 * bar),
    note('right', 3 * bar, 2 * bar),
    note('later', 4 * bar),
  ]
  p.tracks[1].notes = [note('drum', bar, 2 * bar)]
  const clip = extractSection(p, 'b')
  assert.deepEqual(bounds(clip), [['후렴', 0, 2]])
  assert.equal(clip.minBars, 2)
  assert.deepEqual(
    clip.tracks[0].notes.map((n) => [n.start, n.duration]),
    [
      [0, 2 * bar],
      [0, bar],
      [0, 100],
      [bar, bar],
    ],
  )
  assert.deepEqual(clip.tracks[1].notes, [])
  const cut = deleteSectionTime(p, 'b')
  assert.deepEqual(bounds(cut), [['도입', 0, 1]])
  assert.equal(cut.minBars, 4)
  assert.deepEqual(
    cut.tracks[0].notes.map((n) => [n.start, n.duration]),
    [
      [bar, 2 * bar],
      [bar, bar],
      [2 * bar, bar],
      [2 * bar, 100],
    ],
  )
  assert.equal(cut.tracks[0].notes[0].id, 'spans')
  assert.doesNotThrow(() => checkedProject(cut))
})
