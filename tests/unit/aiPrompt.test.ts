import assert from 'node:assert/strict'
import test from 'node:test'
import { buildPrompt, repairPrompt, syntaxGuide, tasks, type PromptOptions } from '@/core/ai/prompt'
import { parseSong } from '@/core/ai/parse'
import { blank, instruments } from '@/core/project'

const options: PromptOptions = {
  idea: '',
  task: '',
  genre: '',
  mood: [],
  bpm: '',
  meter: '',
  key: '',
  bars: '',
  instruments: [],
  difficulty: '',
  form: '',
  style: '',
  rhythm: '',
  density: '',
  dynamics: '',
  range: '',
  loop: false,
  language: 'ko',
  freedom: '',
}

test('empty choices stay open, while the two language guides contain a playable example', () => {
  for (const language of ['ko', 'en'] as const) {
    const prompt = buildPrompt({ ...options, language, mood: [' ', ''] }, '   ')
    assert.doesNotMatch(prompt, /undefined|NaN|<reference>| — /)
    const guide = syntaxGuide(language)
    assert.ok(prompt.includes(guide))
    for (const name of Object.values(instruments)) assert.ok(guide.includes(name))
    assert.match(guide, /@note C4 0 1\/2 90/)
    const { project, bars, warnings } = parseSong(
      guide.slice(guide.indexOf('@title Rainy Night')),
      blank(),
    )
    assert.deepEqual(warnings, [])
    assert.equal(bars, 2)
    assert.deepEqual(
      project.tracks.map((t) => t.program),
      [0, 33],
    )
    assert.equal(project.tracks[0].notes.filter((n) => n.start === 3 * project.ppq).length, 3)
    assert.deepEqual(
      project.tracks[0].notes.slice(-5).map((n) => n.velocity),
      [83, 77, 83, 77, 74],
    )
  }
})

test('English prompt localizes presets while retaining custom text and all advanced choices', () => {
  const request: PromptOptions = {
    idea: '비 내리는 새벽',
    task: '전체 작곡',
    genre: '피아노 발라드',
    mood: ['잔잔한', '아련한', '여름 저녁'],
    bpm: '97',
    meter: '7/8',
    key: 'Bb Minor',
    bars: '8',
    instruments: ['Cello', 'GM 128'],
    difficulty: '중급',
    form: 'Verse–Chorus',
    style: '아르페지오',
    rhythm: '싱코페이션',
    density: '여유롭게',
    dynamics: '자연스럽게',
    range: 'C3–A5',
    loop: true,
    language: 'en',
    freedom: '엄격하게',
  }
  const snapshot = structuredClone(request)
  const prompt = buildPrompt(request)
  for (const term of [
    '비 내리는 새벽',
    'piano ballad',
    'calm, wistful, 여름 저녁',
    '97',
    '7/8',
    'Bb Minor',
    'Cello, GM 128',
    'intermediate',
    'Verse–Chorus',
    'arpeggios',
    'syncopation',
    'sparse',
    'natural',
    'C3–A5',
    'seamless loop',
    'strictly',
    '4 × 7 / 8 = 3.5',
    '3.5 × 8 = 28',
  ])
    assert.ok(prompt.includes(term), term)
  assert.doesNotMatch(prompt, /아련한|자연스럽게|엄격하게/)
  assert.deepEqual(request, snapshot)
})

test('bar math uses quarter-note beats, including odd meters and unspecified lengths', () => {
  assert.match(buildPrompt({ ...options, meter: '5/16', bars: '3' }), /1.25 × 3 = 3.75박/)
  assert.match(buildPrompt({ ...options, meter: '6/8' }), /4 × 6 \/ 8 = 3박/)
  assert.doesNotMatch(buildPrompt({ ...options, meter: '6/8' }), /트랙당 총/)
  assert.doesNotMatch(buildPrompt({ ...options, meter: '4/0' }), /Infinity|NaN/)
})

test('each task has distinct instructions and continuation excludes the reference from the output', () => {
  const ref = '@track Organ\nD4:1@63'
  for (const language of ['ko', 'en'] as const) {
    const prompts = tasks.map((task) => buildPrompt({ ...options, language, task }, ref))
    assert.equal(new Set(prompts).size, tasks.length)
    assert.equal(tasks.length, 10)
    const continuation = prompts[tasks.indexOf('이어쓰기')]
    assert.equal(continuation.split(ref).length, 2)
    assert.match(continuation, language === 'ko' ? /새 마디만/ : /only new bars/)
    assert.match(continuation, language === 'ko' ? /쉼표를 넣지/ : /pad its length with rests/)
    if (language === 'en') assert.doesNotMatch(prompts.join(''), /[가-힣]/)
  }
})

test('repair requests contain the original score and ordered diagnostics exactly once', () => {
  const raw = '@track Flute\nH3:4@999'
  const errors = ['Invalid pitch', 'Velocity out of range']
  const prompt = repairPrompt(raw, errors, 'en')
  assert.equal(prompt.split(raw).length, 2)
  assert.ok(prompt.includes('- Invalid pitch\n- Velocity out of range'))
  assert.match(prompt, /entire corrected score/)
  assert.match(prompt, /Retain any existing precision @note/)
  const korean = repairPrompt(raw, [], 'ko')
  assert.doesNotMatch(korean, /검사 결과/)
  assert.match(korean, /수정한 전체 악보만/)
})
