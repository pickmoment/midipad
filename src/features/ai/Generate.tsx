import { useMemo, useState } from 'react'
import { Eye, RotateCcw, ArrowLeft, Check, ChevronDown } from 'lucide-react'
import { buildPrompt, sectionTiming, tasks, type PromptOptions } from '@/core/ai/prompt'
import { songText } from '@/core/ai/transfer'
import type { Section } from '@/core/model'
import { extractSection } from '@/core/sections'
import { instruments } from '@/core/project'
import { activeTrack, useProject } from '@/stores/project'
import { useDraft } from './draft'
import { defaults, genres, moods, keys, advanced, commonInstruments } from './options'
import CopyButton from './CopyButton'
import { Presets } from './Presets'
import styles from './Ai.module.css'

const labels: Record<string, string> = {
  'Grand Piano': '피아노',
  Strings: '스트링',
  'Finger Bass': '베이스',
  'Drum Kit': '드럼',
  'Acoustic Guitar': '기타',
  'Warm Pad': '신스 패드',
}
const scopes = ['포함 안 함', '선택 노트', '현재 트랙', '전체 프로젝트']
const withReference = ['반주', '이어쓰기', '편곡', '변주', '화성 추가', '자연스럽게']
const meters = ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8']

function Choices({
  items,
  value,
  change,
}: {
  items: readonly string[]
  value: string[]
  change: (next: string[]) => void
}) {
  return (
    <div className={styles.chips}>
      {items.map((item) => {
        const active = value.includes(item)
        return (
          <button
            key={item}
            aria-pressed={active}
            onClick={() => change(active ? value.filter((v) => v !== item) : [...value, item])}
          >
            {active && <Check size={12} />}
            {labels[item] ?? item}
          </button>
        )
      })}
    </div>
  )
}

function Select({
  label,
  items,
  value,
  change,
  auto = true,
  disabled,
}: {
  label: string
  items: readonly string[]
  value: string
  change: (next: string) => void
  auto?: boolean
  disabled?: boolean
}) {
  return (
    <label>
      {label}
      <select value={value} disabled={disabled} onChange={(e) => change(e.target.value)}>
        {auto && <option value="">AI 선택</option>}
        {items.map((item) => (
          <option key={item}>{item}</option>
        ))}
      </select>
    </label>
  )
}

export default function Generate({ section }: { section?: Section }) {
  const p = useProject((s) => s.project)
  const track = useProject(activeTrack)
  const selection = useProject((s) => s.selection)
  const saved = useDraft((s) => s.options)
  const initial = useMemo(() => defaults(p, section), [p, section])
  const base = saved ?? initial
  const opts = section ? { ...base, ...sectionTiming(p, section) } : base
  const index = section ? (p.sections?.findIndex((s) => s.id === section.id) ?? -1) : -1
  const previous = index > 0 ? p.sections?.[index - 1] : undefined
  const sources = section ? [...scopes, '선택 구간', ...(previous ? ['이전 구간'] : [])] : scopes
  const [preview, show] = useState(false)
  const [revision, resetPresets] = useState(0)
  const scope = useDraft((s) => s.scope)
  function choose(scope: number) {
    useDraft.setState({ scope })
  }
  function suggestScope(task: string) {
    if (!withReference.includes(task)) return 0
    if (section) {
      const range = task === '이어쓰기' && previous ? previous : section
      return p.tracks.some((t) =>
        t.notes.some((n) => n.start < range.end && n.start + n.duration > range.start),
      )
        ? range === section
          ? 4
          : 5
        : 0
    }
    return selection.size ? 1 : track.notes.length ? 2 : p.tracks.some((t) => t.notes.length) ? 3 : 0
  }
  function change(patch: Partial<PromptOptions>) {
    if (patch.task !== undefined) choose(suggestScope(patch.task))
    useDraft.setState({ options: { ...base, ...patch } })
  }
  const reference = useMemo(() => {
    if (!scope) return { text: '' }
    try {
      const range = scope === 4 ? section : scope === 5 ? previous : undefined
      if (scope >= 4 && !range) return { text: '' }
      const source = range ? extractSection(p, range.id) : scope === 2 ? { ...p, tracks: [track] } : p
      return { text: songText(source, scope === 1 ? selection : undefined) }
    } catch (reason) {
      return { text: '', error: (reason as Error).message }
    }
  }, [p, selection, scope, track, section, previous])
  const problem =
    reference.error ||
    (opts.bpm && (+opts.bpm < 3.57 || +opts.bpm > 2000) ? 'BPM은 3.57~2000 사이로 입력하세요.' : '') ||
    (opts.bars && (!Number.isInteger(+opts.bars) || +opts.bars < 1 || +opts.bars > 10000)
      ? '길이는 1~10,000마디 사이의 정수로 입력하세요.'
      : '')
  const prompt = problem
    ? ''
    : buildPrompt(opts, reference.text, section ? { project: p, section } : undefined)
  const available = Object.values(instruments).filter(
    (item) => !commonInstruments.includes(item) && !opts.instruments.includes(item),
  )
  return (
    <>
      {preview ? (
        <div className={styles.section}>
          <div className={styles.between}>
            <b>AI에 전달할 지침</b>
            <small>{prompt.length.toLocaleString()}자</small>
          </div>
          <textarea
            aria-label="생성된 지침"
            className={styles.prompt}
            readOnly
            value={prompt}
            onFocus={(e) => e.target.select()}
          />
          <small>복사한 내용을 사용하는 AI에 붙여넣고, 받은 답변을 결과 가져오기에 붙여넣으세요.</small>
        </div>
      ) : (
        <>
          <div className={styles.between}>
            <Presets key={revision} options={opts} apply={change} />
            <button
              aria-label="초기화"
              title="초기화"
              className={styles.link}
              onClick={() => {
                change(initial)
                resetPresets(revision + 1)
              }}
            >
              <RotateCcw size={14} />
              <span>초기화</span>
            </button>
          </div>
          <label>
            어떤 곡을 만들까요?
            <textarea
              value={opts.idea}
              maxLength={4000}
              rows={2}
              placeholder="예) 비 오는 밤, 조용한 피아노로 시작해 후반에 스트링이 차오르는 곡"
              onChange={(e) => change({ idea: e.target.value })}
            />
          </label>
          <div className={styles.grid}>
            <Select
              label="작곡 유형"
              items={tasks}
              auto={false}
              value={opts.task}
              change={(task) =>
                change({
                  task,
                  instruments:
                    task === '드럼' ? ['Drum Kit'] : opts.task === '드럼' ? [] : opts.instruments,
                })
              }
            />
            <Select
              label="장르"
              items={genres}
              value={opts.genre}
              change={(genre) => change({ genre })}
            />
            <label>
              참고할 음악
              <select value={scope} onChange={(e) => choose(Number(e.target.value))}>
                {sources.map((s, i) => (
                  <option value={i} key={s} disabled={i === 1 && !selection.size}>
                    {s}
                    {i === 1 ? ' (' + selection.size + ')' : i === 2 ? ' · ' + track.name : ''}
                  </option>
                ))}
              </select>
            </label>
            <label>
              지침 언어
              <select
                value={opts.language}
                onChange={(e) => change({ language: e.target.value === 'en' ? 'en' : 'ko' })}
              >
                <option value="ko">한국어</option>
                <option value="en">English</option>
              </select>
            </label>
          </div>
          {scope > 0 && reference.text && (
            <div className={styles.reference}>
              <span>지침에 {sources[scope]}의 악기와 음표가 포함됩니다.</span>
              <CopyButton label="음표만 복사" text={reference.text} />
            </div>
          )}
          <div className={styles.section}>
            <strong>
              분위기 <small>복수 선택</small>
            </strong>
            <Choices items={moods} value={opts.mood} change={(mood) => change({ mood })} />
          </div>
          <div className={styles.grid}>
            <label>
              BPM
              <input
                type="number"
                min="3.57"
                max="2000"
                step="any"
                value={opts.bpm}
                disabled={!!section}
                placeholder="AI 선택"
                onChange={(e) => change({ bpm: e.target.value })}
              />
            </label>
            <Select
              label="박자"
              items={[...new Set([...meters, initial.meter, opts.meter].filter(Boolean))]}
              value={opts.meter}
              disabled={!!section}
              change={(meter) => change({ meter })}
            />
            <Select label="조성" items={keys} value={opts.key} change={(key) => change({ key })} />
            <label>
              길이 (마디)
              <input
                type="number"
                min={1}
                max={10000}
                value={opts.bars}
                disabled={!!section}
                placeholder="AI 선택"
                onChange={(e) => change({ bars: e.target.value })}
              />
            </label>
          </div>
          {opts.task === '드럼' ? (
            <small>드럼 패턴은 Drum Kit 트랙으로 생성합니다.</small>
          ) : (
            <div className={styles.section}>
              <div className={styles.between}>
                <strong>
                  악기 구성{' '}
                  <small>
                    {opts.instruments.length
                      ? opts.instruments.length + '개 선택'
                      : '미선택 시 AI가 결정'}
                  </small>
                </strong>
                <select
                  className={styles.add}
                  aria-label="악기 추가"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) change({ instruments: [...opts.instruments, e.target.value] })
                  }}
                >
                  <option value="">+ 다른 악기</option>
                  {available.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </div>
              <Choices
                items={[...new Set([...commonInstruments, ...opts.instruments])]}
                value={opts.instruments}
                change={(instruments) => change({ instruments })}
              />
            </div>
          )}
          <details className={styles.advanced}>
            <summary>
              고급 설정 <ChevronDown size={15} />
            </summary>
            <div className={styles.grid}>
              {advanced
                .filter(([field]) => !section || field !== 'form')
                .map(([field, label, items]) => (
                  <Select
                    key={field}
                    label={label}
                    items={items}
                    value={opts[field]}
                    change={(value) => change({ [field]: value })}
                  />
                ))}
              <label>
                음역
                <input
                  value={opts.range}
                  placeholder="예) C3–G5"
                  maxLength={60}
                  onChange={(e) => change({ range: e.target.value })}
                />
              </label>
            </div>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={opts.loop}
                onChange={(e) => change({ loop: e.target.checked })}
              />
              끝과 시작이 이어지는 루프로 만들기
            </label>
          </details>
        </>
      )}
      {problem && <div role="alert">{problem}</div>}
      <div className={styles.footer}>
        <button disabled={!preview && !prompt} onClick={() => show(!preview)}>
          {preview ? <ArrowLeft size={15} /> : <Eye size={15} />}
          {preview ? '설정으로' : '지침 미리보기'}
        </button>
        <CopyButton primary text={prompt} label="AI 지침 복사" />
      </div>
    </>
  )
}
