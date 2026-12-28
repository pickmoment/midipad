import { useState } from 'react'
import { Copy, Check } from 'lucide-react'
import styles from './Ai.module.css'

export default function CopyButton({
  text,
  label,
  primary = false,
}: {
  text: string
  label: string
  primary?: boolean
}) {
  const [manual, setManual] = useState(false)
  const [copied, setCopied] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(text)
      setManual(false)
      setTimeout(() => setCopied(''), 2000)
    } catch {
      setManual(true)
    }
  }
  const done = !!text && copied === text
  return (
    <>
      <button
        type="button"
        className={primary ? styles.action : undefined}
        disabled={!text}
        onClick={copy}
        aria-label={label}
      >
        {done ? <Check size={15} /> : <Copy size={15} />}
        <span aria-live="polite">{done ? '복사 완료' : label}</span>
      </button>
      {manual && (
        <div className={styles.manual}>
          <p>클립보드에 접근할 수 없습니다. 아래 내용을 직접 복사하세요.</p>
          <textarea
            aria-label="직접 복사"
            autoFocus
            readOnly
            value={text}
            onFocus={(e) => e.target.select()}
          />
        </div>
      )}
    </>
  )
}
