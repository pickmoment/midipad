import assert from 'node:assert/strict'
import test from 'node:test'
import { makeScore } from '@/core/audio/score'
import { readMidi } from '@/core/midi/reader'
import { writeMidi } from '@/core/midi/writer'
import { barTicks, type Track } from '@/core/model'
import { arrangeProject, melodySource, previewProject } from '@/core/music/arrangement'
import { makeNote } from '@/core/music/note'
import { blank, makeTrack } from '@/core/project'
import { checkedProject } from '@/core/projectFile'
import { initialProject, pushProject, travel } from '@/stores/project'

const options: Parameters<typeof arrangeProject>[1] = {
  symbols: ['Fmaj9', 'Am7/E', 'Dm9', 'G13'],
  start: 1920,
  smooth: true,
  flavor: 'citypop',
  parts: ['keys', 'bass', 'drums', 'strings', 'guitar'],
  density: 65,
  swing: 12,
  variation: 1,
}

test('the selected melody starts at its first bar, ignores percussion and includes held notes', () => {
  const track = blank().tracks[0]
  const drum = { ...makeNote(36, 0, 120, 90), channel: 9 }
  const lead = makeNote(67, 2300, 1900, 89)
  track.notes = [drum, makeNote(72, 0, 480, 80), lead]
  const source = melodySource(track, new Set([lead.id, drum.id]), 6300, 1920)
  assert.deepEqual(source.selection, [lead])
  assert.equal(source.track.length, 2)
  assert.equal(source.selectedBar, 1)
  assert.equal(source.selectedBars, 2)
  assert.equal(source.cursorBar, 3)
  assert.equal(melodySource({ ...track, channel: 9 }, new Set(), 0, 1920).track.length, 0)
})

test('preview isolates the reference, adding five parts preserves original tracks and undoes once', () => {
  const p = blank()
  p.numerator = 3
  p.bpm = 86
  const lead = p.tracks[0]
  lead.solo = true
  lead.notes = [{ ...makeNote(70, 2100, 480, 78), channel: 1 }]
  p.tracks.push(makeTrack(p.tracks, 42))
  p.tracks[1].notes.push(makeNote(74, 2400, 240, 72))
  const snapshot = structuredClone(p)
  const start = barTicks(p)
  const { result, tracks, end } = arrangeProject(p, { ...options, start })
  assert.equal(end, start * 5)
  assert.deepEqual(
    tracks.map((t) => t.channel),
    [2, 3, 9, 4, 5],
  )
  assert(
    tracks.every(
      (t) =>
        t.notes.length &&
        t.notes.every(
          (n) => n.start >= start && n.start + n.duration <= end && result.selection.has(n.id),
        ),
    ),
  )
  const preview = previewProject(p, lead, lead.notes, tracks)
  assert.equal(makeScore(preview, start, end).length, result.selection.size + 1)
  assert.equal(makeScore(previewProject(p, lead, [], tracks), start, end).length, result.selection.size)
  assert.deepEqual(result.project.tracks.slice(0, 2), snapshot.tracks)
  assert.deepEqual(p, snapshot)
  checkedProject(result.project)
  assert.equal(travel(pushProject(initialProject(p), result.project), false).project, p)
})

test('generated tracks keep their channel, timing and pitches through a MIDI file', () => {
  const p = blank()
  p.tracks[0].notes.push(makeNote(67, 0, 480, 72))
  const { result, tracks } = arrangeProject(p, options)
  const imported = readMidi(writeMidi(result.project), 'arranged.mid')
  const notes = (track: Track) =>
    track.notes.map((n) => [n.start, n.duration, n.pitch, n.velocity, n.channel]).sort()
  assert.deepEqual(imported.tracks.slice(1).map(notes), tracks.map(notes))
})

test('invalid progressions and exhausted melodic channels do not partly apply', () => {
  const p = blank()
  assert.throws(() => arrangeProject(p, { ...options, symbols: ['C', 'bad'] }), /코드/)
  assert.throws(() => arrangeProject(p, { ...options, symbols: Array(65).fill('C') }), /64/)
  assert.throws(() => arrangeProject(p, { ...options, parts: [] }), /악기/)
  while (p.tracks.length < 14) p.tracks.push(makeTrack(p.tracks, 0))
  assert.throws(() => arrangeProject(p, options), /채널/)
  assert.equal(p.tracks.length, 14)
  assert.equal(arrangeProject(p, { ...options, parts: ['drums'] }).tracks[0].channel, 9)
})
