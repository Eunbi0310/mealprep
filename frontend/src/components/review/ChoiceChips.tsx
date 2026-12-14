/**
 * 하나만 고르는 칩 묶음 (role=radiogroup, 프로토타입 15 · 16 chip-group)
 * - 고른 칩 앞에 체크 아이콘. 화살표 키로 옆 칩으로 옮기며 고름 (roving tabindex)
 * - 칩마다 누르는 곳 48px (components.css .chip::after)
 */
import { useRef, type KeyboardEvent } from 'react'
import { Icon } from '@/components/common/Icon'

interface ChoiceChipsProps<T extends string> {
  options: ReadonlyArray<{ value: T; label: string }>
  value: T | null | undefined
  onChange: (value: T) => void
  labelledBy: string
  className?: string
  /** 고른 칩 앞 체크 (16 · 15는 칸이 좁아 숨김) */
  checkMark?: boolean
}

const NEXT_KEYS = ['ArrowRight', 'ArrowDown']
const PREV_KEYS = ['ArrowLeft', 'ArrowUp']

export function ChoiceChips<T extends string>({ options, value, onChange, labelledBy, className, checkMark = true }: ChoiceChipsProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null)
  const focusIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = NEXT_KEYS.includes(e.key) ? 1 : PREV_KEYS.includes(e.key) ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (index + step + options.length) % options.length
    onChange(options[next].value)
    groupRef.current?.querySelectorAll<HTMLButtonElement>('.chip')[next]?.focus()
  }

  return (
    <div ref={groupRef} className={['chip-group', className].filter(Boolean).join(' ')} role="radiogroup" aria-labelledby={labelledBy}>
      {options.map((o, i) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            className="chip"
            role="radio"
            aria-checked={on}
            tabIndex={i === focusIndex ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {on && checkMark && <Icon name="check" size={16} />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
