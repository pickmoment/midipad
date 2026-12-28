import { useState } from 'react'
import { Download, Trash2 } from 'lucide-react'
import { installModel, removeModel, useAudioModel } from '@/services/audioModel'
import styles from './Transcribe.module.css'

const labels = {
  checking: '확인 중…',
  absent: '미설치',
  outdated: '재설치 필요',
  installed: '설치됨',
  installing: '다운로드 중…',
  removing: '삭제 중…',
  unavailable: '설치 불가',
}

export default function AudioModel({ onDecline }: { onDecline?: () => void }) {
  const { status, size, error } = useAudioModel(!onDecline)
  const [confirm, setConfirm] = useState(false)
  const installed = status === 'installed'
  const available = status === 'absent' || status === 'outdated'
  const canRemove = !onDecline && (installed || status === 'outdated')
  const capacity = size && import.meta.env.PROD ? (size / 1_000_000).toFixed(1) + ' MB' : '약 2.7 MB'
  return (
    <section className={styles.model} aria-label="AI 화음 모델">
      <div className={styles.info}>
        <b>AI 화음 모델</b>
        <small role="status">
          {labels[status]} · {capacity}
        </small>
      </div>
      {canRemove && confirm ? (
        <>
          <p>이 기기에서 AI 화음 모델을 삭제할까요? 프로젝트와 변환한 음표는 유지됩니다.</p>
          <div className={styles.row}>
            <button onClick={() => setConfirm(false)}>취소</button>
            <button
              className={styles.red}
              onClick={() => {
                setConfirm(false)
                void removeModel()
              }}
            >
              삭제 확인
            </button>
          </div>
        </>
      ) : (
        <>
          {available && (
            <p>
              {onDecline
                ? 'AI 화음에 필요한 Basic Pitch 모델과 실행 파일을 다운로드할까요? '
                : 'Basic Pitch 모델과 실행 파일을 설치하면 오프라인에서도 화음을 분석할 수 있습니다. '}
              단일 멜로디는 설치 없이 사용할 수 있습니다.
            </p>
          )}
          <div className={styles.row}>
            {onDecline && <button onClick={onDecline}>단일 멜로디로 돌아가기</button>}
            {canRemove && (
              <button className="btn" onClick={() => setConfirm(true)}>
                <Trash2 />
                모델 삭제
              </button>
            )}
            {available && (
              <button className={onDecline ? 'primary' : 'btn'} onClick={installModel}>
                <Download />
                {status === 'outdated' ? '모델 재설치' : '모델 설치'}
              </button>
            )}
          </div>
        </>
      )}
      {error && (
        <div role="alert" className={styles.red}>
          {error}
        </div>
      )}
    </section>
  )
}
