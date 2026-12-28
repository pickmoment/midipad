import { useState } from 'react'
import { BookmarkPlus, Trash2 } from 'lucide-react'
import type { PromptOptions } from '@/core/ai/prompt'
import { readPresets, storePresets, type Preset } from './options'
import styles from './Ai.module.css'

export function Presets({
  options,
  apply,
}: {
  options: PromptOptions
  apply: (options: PromptOptions) => void
}) {
  const [items, setItems] = useState(() => readPresets(options))
  const [name, setName] = useState('')
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [selected, select] = useState('')
  function save(next: Preset[], current: string) {
    try {
      storePresets(next)
      setItems(next)
      setOpen(false)
      select(current)
      setName('')
      setError('')
    } catch {
      setError('기기 저장 공간을 확인하세요. 프리셋을 저장할 수 없습니다.')
    }
  }
  const exists = items.some((item) => item.name === name.trim())
  return (
    <div className={styles.presets}>
      <div className={styles.row}>
        <select
          aria-label="프리셋"
          value={selected}
          onChange={(e) => {
            const next = items.find((item) => item.name === e.target.value)
            if (next) apply(next.options)
            select(e.target.value)
          }}
        >
          <option value="">내 프리셋{items.length ? ' (' + items.length + ')' : ''}</option>
          {items.map((item) => (
            <option key={item.name}>{item.name}</option>
          ))}
        </select>
        {selected && (
          <button
            aria-label="프리셋 삭제"
            title="프리셋 삭제"
            onClick={() => {
              if (window.confirm('‘' + selected + '’ 프리셋을 삭제할까요?'))
                save(
                  items.filter((p) => p.name !== selected),
                  '',
                )
            }}
          >
            <Trash2 size={15} />
          </button>
        )}
        <button aria-pressed={open} onClick={() => setOpen(!open)}>
          <BookmarkPlus size={15} />
          프리셋 저장
        </button>
      </div>
      {open && (
        <form
          className={styles.row}
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim())
              save(
                [{ name: name.trim(), options }, ...items.filter((p) => p.name !== name.trim())],
                name.trim(),
              )
          }}
        >
          <input
            aria-label="프리셋 이름"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={45}
            placeholder="프리셋 이름"
          />
          <button className={styles.action} disabled={!name.trim()}>
            {exists ? '덮어쓰기' : '저장'}
          </button>
        </form>
      )}
      {error && <div role="alert">{error}</div>}
    </div>
  )
}
