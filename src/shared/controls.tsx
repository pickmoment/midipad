import { useRef, useEffect, type ReactNode, type CSSProperties } from 'react'
import { VolumeX, Volume2, X, type LucideIcon } from 'lucide-react'
export function Btn({
  icon: Icon,
  label,
  on,
  click,
  disabled,
  children,
  cls = '',
}: {
  icon: LucideIcon
  label: string
  on?: boolean
  click: () => void
  disabled?: boolean
  children?: ReactNode
  cls?: string
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      disabled={disabled}
      className={'btn ' + cls + (on ? ' on' : '')}
      onClick={click}
    >
      <Icon size={17} />
      {children}
    </button>
  )
}
export function Level({
  value,
  change,
  label,
}: {
  value: number
  change: (v: number) => void
  label: string
}) {
  const prev = useRef(1)
  return (
    <div className="level">
      <Btn
        icon={value === 0 ? VolumeX : Volume2}
        label={label + ' 음소거'}
        click={() => {
          if (value) prev.current = value
          change(value ? 0 : prev.current)
        }}
      />
      <input
        aria-label={label}
        type="range"
        step=".01"
        value={value}
        style={{ '--value': value * 100 + '%' } as CSSProperties}
        min={0}
        max={1}
        onChange={(e) => change(+e.target.value)}
      />
      <small>{Math.round(value * 100)}%</small>
    </div>
  )
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section className="sheet">
        <div className="sheetTitle">
          <h2>{title}</h2>
          <Btn icon={X} label="닫기" click={close} />
        </div>
        {children}
      </section>
    </dialog>
  )
}
