import { useEffect, useState } from 'react'
import { BookOpen, Download, Sparkles, Import } from 'lucide-react'
import { syntaxGuide } from '@/core/ai/prompt'
import { sectionBars } from '@/core/sections'
import { useProject } from '@/stores/project'
import { useActiveSection } from '@/features/sections/state'
import { download } from '@/services/fileSystem'
import { useDraft } from './draft'
import CopyButton from './CopyButton'
import Generate from './Generate'
import ImportSong from './ImportSong'
import styles from './Ai.module.css'

const example = `@title Moonlight
@bpm 88
@time 4/4
@key C Major
@track Grand Piano
E4:8@84 G4:8@76 A4:4@86 G4:4@74 E4:4@65 |
D4:4@78 E4:8@74 D4:8@68 C4:2@72
@track Strings
[C3 E3 G3 B3]:1@53 | [C3 E3 G3]:1@48`
const tabs = [
  ['generate', '지침 생성', Sparkles],
  ['import', '결과 가져오기', Import],
  ['guide', '사용법', BookOpen],
] as const

function Guide() {
  const raw = useDraft((s) => s.raw)
  const language = useDraft((s) => s.options?.language ?? 'ko')
  const guide = syntaxGuide(language)
  return (
    <>
      <ol className={styles.steps}>
        <li>
          <b>지침 만들기</b>
          <p>
            곡의 느낌과 조건을 정하고 AI 지침 복사를 누르세요. 반주와 변주 등은 선택한 음표나 현재 트랙을
            자동으로 참고합니다. 지침 미리보기에서 전송할 내용을 확인하세요.
          </p>
        </li>
        <li>
          <b>원하는 AI에서 작곡하기</b>
          <p>
            사용하는 AI 대화창에 붙여넣고 답변을 복사하세요. MidiPad는 외부 서비스에 곡을 전송하지
            않습니다.
          </p>
        </li>
        <li>
          <b>결과 확인하기</b>
          <p>
            결과 가져오기에 답변을 붙여넣으세요. 짧은 마디는 쉼표로 채우고 오류가 있으면 AI 수정 요청을
            복사할 수 있습니다. 미리 듣고 새 곡으로 열거나 작업 중인 곡에 적용하세요.
          </p>
        </li>
      </ol>
      <div className={styles.row}>
        <button
          onClick={() => {
            if (!raw || window.confirm('입력한 응답을 예시로 바꿀까요?'))
              useDraft.setState({ tab: 'import', raw: example })
          }}
        >
          예시로 연습하기
        </button>
        <button
          onClick={() =>
            download(
              new Blob([guide], { type: 'text/plain;charset=utf-8' }),
              'MidiPad-' + language + '.txt',
            )
          }
        >
          <Download size={15} />
          문법 설명서 다운로드
        </button>
      </div>
      <details className={styles.advanced}>
        <summary>문법 설명서 · {language === 'ko' ? '한국어' : 'English'}</summary>
        <pre>{guide}</pre>
        <CopyButton label="문법 복사" text={guide} />
      </details>
    </>
  )
}

export default function AiComposer() {
  const tab = useDraft((s) => s.tab)
  const active = useActiveSection()
  const p = useProject((s) => s.project)
  const [useRange, setRange] = useState(true)
  const section = useRange ? active : undefined
  // A later session may have a different project or selection.
  useEffect(
    () => () => {
      useDraft.setState({ scope: 0 })
    },
    [],
  )
  return (
    <div className={styles.root}>
      <div className={styles.tabs}>
        {tabs.map(([id, label, Icon]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => useDraft.setState({ tab: id })}>
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>
      {active && tab !== 'guide' && (
        <label className={styles.range} style={{ borderLeftColor: active.color }}>
          <input
            type="checkbox"
            checked={useRange}
            onChange={(e) => {
              setRange(e.target.checked)
              useDraft.setState({ scope: 0 })
            }}
          />
          <strong>
            {active.name} · {sectionBars(p, active)}마디
          </strong>
          <small>
            {tab === 'generate' ? '구간 길이와 앞뒤 구성을 지침에 포함' : '이 구간에 맞춰 가져오기'}
          </small>
        </label>
      )}
      {tab === 'generate' ? (
        <Generate section={section} />
      ) : tab === 'import' ? (
        <ImportSong example={example} section={section} />
      ) : (
        <Guide />
      )}
    </div>
  )
}
