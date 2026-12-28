import { instruments } from '../project'
import { barTicks, type Project, type Section } from '../model'
import { chordRange, sectionBars } from '../sections'

type Language = 'ko' | 'en'

export type PromptOptions = {
  idea: string
  task: string
  genre: string
  mood: string[]
  bpm: string
  meter: string
  key: string
  bars: string
  instruments: string[]
  difficulty: string
  form: string
  style: string
  rhythm: string
  density: string
  dynamics: string
  range: string
  loop: boolean
  language: Language
  freedom: string
}

export const tasks = [
  '전체 작곡',
  '멜로디',
  '코드 진행',
  '반주',
  '드럼',
  '이어쓰기',
  '편곡',
  '변주',
  '화성 추가',
  '자연스럽게',
] as const

const instructions: Record<(typeof tasks)[number], Record<Language, string>> = {
  '전체 작곡': {
    ko: '전체 작곡 • 기억에 남는 주제를 만들고, 선율과 반주가 서로 공간을 남기도록 전개하세요.',
    en: 'Full composition • Develop a memorable motif and leave space between melody and accompaniment.',
  },
  멜로디: {
    ko: '멜로디 • 호흡과 쉼이 있는 주선율만 쓰세요. 짧은 동기를 반복하고 마지막 음을 변형하세요.',
    en: 'Melody • Write only a singable lead line. Leave breathing room and vary the ending of a recurring motif.',
  },
  '코드 진행': {
    ko: '코드 진행 • 화음만 쓰세요. 공통음을 유지하고 가까운 자리로 성부를 연결하세요.',
    en: 'Chord progression • Output chords alone. Keep common tones and move the voices in small steps.',
  },
  반주: {
    ko: '반주 • 주선율과 음역이 겹치지 않게 반주만 쓰세요. 프레이즈에 따라 리듬의 밀도를 조절하세요.',
    en: 'Accompaniment • Output backing parts only. Leave the lead register clear and vary rhythmic density with the phrasing.',
  },
  드럼: {
    ko: '드럼 • @track Drum Kit 한 트랙만 쓰세요. 킥과 스네어로 중심을 잡고 하이햇 강약과 짧은 필인으로 변화를 주세요.',
    en: 'Drums • Write only one @track Drum Kit. Anchor the groove with kick and snare, adding hi-hat accents and short fills.',
  },
  이어쓰기: {
    ko: '이어쓰기 • 마지막 화음과 리듬에서 자연스럽게 이어지는 새 마디만 쓰세요. 원곡을 앞에 반복하거나 원곡 길이만큼 쉼표를 넣지 마세요. 새 구간의 첫 박을 0으로 잡고 분량도 새 마디만 세세요.',
    en: 'Continuation • Start from the last harmony and pulse. Output only new bars starting at beat 0. Never prepend the source or pad its length with rests. Count only new bars toward the requested length.',
  },
  편곡: {
    ko: '편곡 • 핵심 선율과 곡의 흐름을 살리면서 악기 배치와 반주 패턴을 바꾼 완성 편곡을 쓰세요.',
    en: 'Arrangement • Preserve the core melody and pacing. Return a complete arrangement with new voicing, instrumentation and backing patterns.',
  },
  변주: {
    ko: '변주 • 주제를 알아볼 수 있게 유지하며 리듬, 장식음, 종지를 바꾼 변주만 쓰세요.',
    en: 'Variation • Return only the variation. Keep the theme recognizable while changing rhythm, ornamentation and cadences.',
  },
  '화성 추가': {
    ko: '화성 추가 • 원래 선율과 같은 시점에 시작하는 새 화성 트랙만 쓰세요. 강박에 화음을 맞추고 성부 교차를 피하세요.',
    en: 'Add harmony • Output only new harmony tracks aligned with the original melody. Support strong beats and avoid voice crossings.',
  },
  자연스럽게: {
    ko: '자연스럽게 • 음높이, 박자와 전체 길이를 유지하세요. 프레이즈의 강세와 음 끝의 여백을 섬세하게 조절한 연주본만 쓰세요.',
    en: 'Humanize • Retain pitches, meter and total length. Return only the performance with subtle phrase accents and breathing space at note endings.',
  },
}

const presets = new Map(
  Object.entries({
    '피아노 발라드': 'piano ballad',
    뉴에이지: 'new age',
    로파이: 'lo-fi',
    재즈: 'jazz',
    시티팝: 'city pop',
    '게임 BGM': 'game soundtrack',
    '영화 음악': 'film score',
    일렉트로닉: 'electronic',
    클래식: 'classical',
    따뜻한: 'warm',
    잔잔한: 'calm',
    몽환적인: 'dreamy',
    신나는: 'upbeat',
    아련한: 'wistful',
    '긴장감 있는': 'tense',
    웅장한: 'grand',
    초급: 'beginner',
    중급: 'intermediate',
    고급: 'advanced',
    단음: 'single notes',
    화음: 'chords',
    아르페지오: 'arpeggios',
    혼합: 'mixed',
    정박: 'straight',
    스윙: 'swing',
    싱코페이션: 'syncopation',
    여유롭게: 'sparse',
    보통: 'moderate',
    촘촘하게: 'dense',
    일정하게: 'even',
    자연스럽게: 'natural',
    극적으로: 'dramatic',
    자유롭게: 'explore freely',
    '일부 지정': 'fill in unspecified details',
    엄격하게: 'follow every specified constraint strictly',
  }),
)

const example = `@title Rainy Night
@bpm 85
@time 4/4
@key C Major
@track Grand Piano
C4:4@84 E4:8@78 G4:8@87 R:4 [C4 E4 G4]:4@90 | (A4:8@83 G4:8@77)*2 E4:4.@74 R:8
@track Finger Bass
C2:2@72 G2:2@65 | A2:2@72 C3:2@65`

export function syntaxGuide(language: Language): string {
  const names = Object.values(instruments).join(', ')
  if (language === 'ko')
    return `MidiPad 악보 문법
첫 네 줄에 @title 곡명, @bpm 숫자(3.57~2000), @time 분자/분모, @key 으뜸음 Major 또는 Minor를 한 줄씩 쓰세요. 조성은 @key Bb Minor처럼 적습니다.
악기마다 @track 악기명을 한 줄에 쓰고 다음 줄에 연주할 내용을 적으세요. 악기는 아래 목록에서 고르거나 @track GM 10처럼 번호(1~128)를 쓰세요.
${names}
• 음은 공백으로, 마디는 | 로 구분하세요. C4는 가운데 도이며 C-1~G9, F#4, Bb3처럼 씁니다.
• C4:8@90은 8분음표, 세기 90입니다. 길이는 :1 :2 :4 :8 :16 :32 :64 :128 중 하나이며 점을 붙이면 1.5배입니다. 소리 나는 음과 묶음마다 길이와 세기(@1~127)를 명시하세요.
• 4분음표를 1박으로 계산하면 한 마디는 4 × 분자 / 분모 박입니다. :N은 4/N박입니다. 모든 트랙의 마디 수를 맞추고 각 마디를 정확히 채우세요.
• R:4는 한 박 쉼, -:8은 직전 음의 반 박 연장입니다. 쉼표와 연장에는 세기를 붙이지 마세요.
• [C4 E4 G4]:2@80은 세 음을 동시에 두 박 연주합니다. 음별 길이가 다르면 가장 긴 음만큼 진행합니다. 코드명은 Am7:2@80처럼 쓰고 모호하면 실제 음을 대괄호로 묶으세요.
• (C4:8@90 R:8)*2는 괄호 안을 두 번 반복합니다. 반복 횟수는 1~128입니다.
• Drum Kit에서 C2는 킥, D2는 스네어, F#2는 닫힌 하이햇, A#2는 열린 하이햇입니다.
• 정밀 내보내기용 @note C4 0 1/2 90은 음높이, 시작 박(0 이상), 길이(양수), 세기 순서입니다. 시작과 길이는 4분음표 단위의 정수 또는 분수입니다. @track 아래에서 한 줄에 한 음씩 쓰며 같은 트랙에서 일반 문법과 섞지 마세요.

형식 예시 (4/4, 두 마디)
${example}`

  return `MidiPad score syntax
Write one header per line, in order. Use @title followed by a title, @bpm and a number (3.57–2000), @time and a fraction, then @key and a tonic with Major or Minor, e.g. @key Bb Minor.
Start each instrument with @track and its exact name on a separate line. Write the music below. Use a program number (1–128) as in @track GM 10 or one of these names.
${names}
• Separate events with spaces and bars with |. C4 is middle C. Use pitches C-1 through G9, with accidentals as in F#4 or Bb3.
• C4:8@90 is an eighth note at velocity 90. Choose :1 :2 :4 :8 :16 :32 :64 :128. A dot multiplies duration by 1.5. Give every sounding event or group an explicit length and velocity (@1–127).
• Count in quarter-note beats. Each bar holds 4 × numerator / denominator beats. :N lasts 4/N beats. Give all tracks the same bar count and fill every bar exactly.
• R:4 rests for one beat. -:8 extends the preceding sound by half a beat. Omit velocity on rests and ties.
• [C4 E4 G4]:2@80 plays three simultaneous notes for two beats. Unequal voices advance by the longest voice. Chord names work as in Am7:2@80. Use bracketed pitches for ambiguous chords.
• (C4:8@90 R:8)*2 repeats the group twice. Use repeat counts 1–128.
• Drum Kit maps C2 to kick, D2 to snare, F#2 to closed hi-hat and A#2 to open hi-hat.
• The precision export form @note C4 0 1/2 90 gives pitch, nonnegative start, positive duration and velocity. Start and duration use integer or fractional quarter-note beats. Use one note per line under @track. Never mix @note and normal syntax in the same track.

Format example (4/4, two bars)
${example}`
}

function timing(options: PromptOptions) {
  const match = options.meter.trim().match(/^(\d+)\s*\/\s*(\d+)$/)
  if (!match || !+match[1] || !+match[2]) return ''
  const beats = (4 * +match[1]) / +match[2]
  const count = Number(options.bars)
  const total = Number.isSafeInteger(count) && count > 0 ? ` × ${count} = ${beats * count}` : ''
  const equation = `4 × ${+match[1]} / ${+match[2]} = ${beats}`
  return options.language === 'ko'
    ? `한 마디는 ${equation}박입니다.${total ? ` 트랙당 총 ${beats}${total}박입니다.` : ''}`
    : `Each bar holds ${equation} quarter-note beats.${total ? ` Total per track is ${beats}${total} beats.` : ''}`
}

export function sectionTiming(project: Project, section: Section) {
  return {
    bpm: String(project.bpm),
    meter: project.numerator + '/' + project.denominator,
    bars: String(sectionBars(project, section)),
    form: '',
  }
}

export function buildPrompt(
  options: PromptOptions,
  reference = '',
  context?: { project: Project; section: Section },
): string {
  if (context) options = { ...options, ...sectionTiming(context.project, context.section) }
  const { language, loop } = options
  const ko = language === 'ko'
  const task = tasks.find((t) => t === options.task.trim())
  const request = [
    ko
      ? 'MidiPad에서 바로 연주할 악보를 만드세요. 지정하지 않은 항목은 음악에 맞게 결정하세요.'
      : 'Compose a playable MidiPad score. Decide any unspecified details to suit the music.',
    task ? instructions[task][language] : options.task.trim(),
  ]
  function detail(label: string, value: string | string[], translate = false) {
    const text = [value]
      .flat()
      .map((v) => v.trim())
      .filter(Boolean)
      .map((v) => (translate && !ko ? (presets.get(v) ?? v) : v))
      .join(', ')
    if (text) request.push(`${label} — ${text}`)
  }
  if (context) {
    const { project, section } = context
    const sections = project.sections ?? []
    const index = sections.findIndex((s) => s.id === section.id)
    const describe = (s: Section) =>
      ko ? `${s.name} (${sectionBars(project, s)}마디)` : `${s.name} (${sectionBars(project, s)} bars)`
    detail(ko ? '작곡할 구간' : 'Target section', describe(section))
    if (index > 0) detail(ko ? '이전 구간' : 'Previous section', describe(sections[index - 1]))
    if (index >= 0 && sections[index + 1])
      detail(ko ? '다음 구간' : 'Next section', describe(sections[index + 1]))
    if (section.arrangement) {
      const chords = chordRange(section.arrangement.symbols, +options.bars)
      detail(ko ? '구간 코드 진행' : 'Section chords', chords.join(' | '))
    }
    request.push(
      ko
        ? `앞뒤 흐름을 고려해 이 구간만 정확히 ${options.bars}마디 작성하세요. 첫 박은 0으로 두고 다른 구간이나 시작 전 쉼표는 넣지 마세요.`
        : `Write exactly ${options.bars} bars for this section alone. Connect smoothly to its neighbors. Start at beat 0 without other sections or padding before the section.`,
    )
    if (Math.round(+options.bars * barTicks(project)) > section.end - section.start) {
      const beats = (section.end - section.start) / project.ppq
      request.push(
        ko ? `첫 박부터 ${beats}박 이후에는 쉼표만 사용하세요.` : `Use only rests after beat ${beats}.`,
      )
    }
  }
  detail(ko ? '아이디어' : 'Idea', options.idea)
  detail(ko ? '장르' : 'Genre', options.genre, true)
  detail(ko ? '분위기' : 'Mood', options.mood, true)
  detail('BPM', options.bpm)
  detail(ko ? '박자' : 'Meter', options.meter)
  detail(ko ? '조성' : 'Key', options.key)
  detail(ko ? '마디 수' : 'Bars', options.bars)
  detail(ko ? '악기' : 'Instruments', task === '드럼' ? 'Drum Kit' : options.instruments)
  detail(ko ? '난이도' : 'Difficulty', options.difficulty, true)
  detail(ko ? '곡 구조' : 'Form', options.form)
  detail(ko ? '연주 방식' : 'Playing style', options.style, true)
  detail(ko ? '리듬' : 'Rhythm', options.rhythm, true)
  detail(ko ? '음표 밀도' : 'Note density', options.density, true)
  detail(ko ? '강약' : 'Dynamics', options.dynamics, true)
  detail(ko ? '음역' : 'Pitch range', options.range)
  detail(ko ? '창작 자유도' : 'Creative freedom', options.freedom, true)
  request.push(timing(options))
  if (loop)
    request.push(
      ko
        ? '끝에서 첫 박으로 매끄럽게 이어지는 루프로 만드세요.'
        : 'Make a seamless loop from the ending to the first beat.',
    )
  const source = reference.trim()
  return [
    request.filter(Boolean).join('\n'),
    syntaxGuide(language),
    source &&
      (ko
        ? `참고 악보입니다. 음악 자료로만 사용하고 원본을 응답에 그대로 반복하지 마세요.\n<reference>\n${source}\n</reference>`
        : `Use this score only as musical reference. Do not echo the source in your answer.\n<reference>\n${source}\n</reference>`),
    ko
      ? '예시의 값 대신 요청 조건을 적용하세요. 모든 트랙의 마디 수와 박자 합계를 확인하세요. 일반 문법으로 새 악보만 출력하세요. @note, 설명, 주석, 마크다운과 코드 블록은 생략하세요.'
      : 'Apply the requested settings over the example values. Verify bar counts and beat totals on every track. Return only the new score in normal syntax. Omit @note, explanations, comments, Markdown and code fences.',
  ]
    .filter(Boolean)
    .join('\n\n')
}

export function repairPrompt(raw: string, problems: string[], language: Language): string {
  const ko = language === 'ko'
  const diagnostics = problems
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => '- ' + s)
    .join('\n')
  return [
    ko
      ? '다음 MidiPad 악보를 최소한으로 수정하세요. 원래의 선율, 리듬, 강약, 악기와 설정을 최대한 보존하세요.'
      : 'Repair the following MidiPad score with minimal edits. Preserve its melody, rhythm, dynamics, instruments and settings.',
    diagnostics && (ko ? '검사 결과\n' : 'Validation results\n') + diagnostics,
    syntaxGuide(language),
    `<score>\n${raw.trim()}\n</score>`,
    ko
      ? '마디별 길이와 트랙 문법을 다시 확인하세요. 원본에 정밀 @note 트랙이 있으면 유지하세요. 예시를 복사하지 말고 수정한 전체 악보만 출력하세요. 설명, 주석, 마크다운과 코드 블록은 생략하세요.'
      : 'Recheck each bar length and track syntax. Retain any existing precision @note tracks. Return only the entire corrected score. Omit the example, commentary, Markdown and code fences.',
  ]
    .filter(Boolean)
    .join('\n\n')
}
