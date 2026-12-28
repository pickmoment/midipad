import type { Project, Section } from '@/core/model'
import type { PromptOptions } from '@/core/ai/prompt'
import { letters } from '@/core/music/scales'
import { useSettings } from '@/stores/settings'

export const keys = letters.flatMap((note) => [note + ' Major', note + ' Minor'])
export const commonInstruments = [
  'Grand Piano',
  'Strings',
  'Finger Bass',
  'Drum Kit',
  'Acoustic Guitar',
  'Warm Pad',
]
export const genres = [
  '피아노 발라드',
  '뉴에이지',
  '로파이',
  '재즈',
  '시티팝',
  'K-POP',
  '게임 BGM',
  '영화 음악',
  '일렉트로닉',
  '클래식',
]
export const moods = ['따뜻한', '잔잔한', '몽환적인', '신나는', '아련한', '긴장감 있는', '웅장한']
export const advanced = [
  ['difficulty', '연주 난이도', ['초급', '중급', '고급']],
  ['form', '곡 구성', ['AABA', 'ABAB', 'Verse–Chorus', 'Intro–Verse–Chorus–Outro']],
  ['style', '연주 스타일', ['단음', '화음', '아르페지오', '혼합']],
  ['rhythm', '리듬', ['정박', '스윙', '싱코페이션']],
  ['density', '음표 밀도', ['여유롭게', '보통', '촘촘하게']],
  ['dynamics', '강약 표현', ['일정하게', '자연스럽게', '극적으로']],
  ['freedom', 'AI 자율성', ['자유롭게', '일부 지정', '엄격하게']],
] as const

export function defaults(p: Project, section?: Section): PromptOptions {
  const { root, mode } = section?.arrangement ?? useSettings.getState()
  return {
    idea: '',
    task: '전체 작곡',
    genre: '',
    mood: [],
    bpm: String(p.bpm),
    meter: p.numerator + '/' + p.denominator,
    key: letters[root] + (mode === 'major' ? ' Major' : ' Minor'),
    bars: '8',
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
}

export type Preset = { name: string; options: PromptOptions }
const storageKey = 'midipad:ai-presets-v1'
export function readPresets(template: PromptOptions): Preset[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(values)) return []
    return values.filter((entry: Preset) => {
      const data = entry?.options
      return (
        typeof entry?.name === 'string' &&
        data &&
        ['ko', 'en'].includes(data.language) &&
        (Object.keys(template) as (keyof PromptOptions)[]).every((k) => {
          const value = data[k]
          return Array.isArray(template[k])
            ? Array.isArray(value) && value.every((item) => typeof item === 'string')
            : typeof value === typeof template[k]
        })
      )
    })
  } catch {
    return []
  }
}
export function storePresets(values: Preset[]) {
  localStorage.setItem(storageKey, JSON.stringify(values))
}
