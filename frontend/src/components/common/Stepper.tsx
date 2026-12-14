/**
 * 수 맞추기 (프로토타입 <mp-stepper>, 03 · 08 · 12 · 13 · 18)
 * - −/+ 56px 원 단추, 가운데 숫자 칸(숫자 자판), 위·아래 화살표 키
 * - 범위 밖 값은 받지 않고 빨강 글자 + 흔들림. 끝이면 단추를 흐리게(aria-disabled), 누르면 범위 글자로 알림
 * - validate(n): 화면별 추가 검사 (예: 체크한 통보다 적게 못 줄임). 틀리면 문구
 * - error: 부모가 보여 줄 오류 (서버 거절 등). 값이 바뀌면 부모가 지움
 */
import { useId, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import { replayClass } from '@/utils/motion'
import { Icon } from './Icon'

const SHAKE_MS = 250

interface StepperProps {
  label: string
  min: number
  max: number
  value: number
  onChange: (value: number) => void
  unit?: string
  /** 아래 작은 범위 글자 (예: "1통부터 28통까지") */
  rangeText?: string
  /** 범위 밖 문구 (기본: "{min}{unit}부터 {max}{unit}까지 넣을 수 있어요") */
  errorText?: string
  validate?: (value: number) => string | null
  error?: string | null
  compact?: boolean
  /** 숫자 칸 ref (창이 열릴 때 초점 주기) */
  inputRef?: Ref<HTMLInputElement>
}

export function Stepper({
  label,
  min,
  max,
  value,
  onChange,
  unit = '',
  rangeText,
  errorText,
  validate,
  error,
  compact,
  inputRef,
}: StepperProps) {
  const id = useId()
  const [draft, setDraft] = useState(String(value))
  const [ownError, setOwnError] = useState<string | null>(null)
  const valueBox = useRef<HTMLDivElement>(null)
  const shownError = ownError ?? error ?? null

  // 바깥 값이 바뀌면 칸 글자도 맞춤 (그리는 중에 앞 값과 비교)
  const [seenValue, setSeenValue] = useState(value)
  if (seenValue !== value) {
    setSeenValue(value)
    setDraft(String(value))
  }

  const rangeError = errorText ?? `${min}${unit}부터 ${max}${unit}까지 넣을 수 있어요`

  const fail = (msg: string) => {
    setOwnError(msg)
    setDraft(String(value))
    replayClass(valueBox.current, 'is-shake', SHAKE_MS)
  }

  const set = (raw: string | number) => {
    const n = Number(raw)
    if (String(raw).trim() === '' || !Number.isInteger(n) || n < min || n > max) {
      fail(rangeError)
      return
    }
    const extra = validate?.(n) ?? null
    if (extra) {
      fail(extra)
      return
    }
    setOwnError(null)
    setDraft(String(n))
    if (n !== value) onChange(n)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      set(value + 1)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      set(value - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      set(draft)
    }
  }

  const atMin = value <= min
  const atMax = value >= max
  return (
    <mp-stepper className={compact ? 'is-compact' : undefined}>
      <div className="stepper" role="group" aria-label={label}>
        <button
          type="button"
          className="btn btn-round"
          aria-label={`${label} 1 줄이기`}
          aria-disabled={atMin}
          onClick={() => (atMin ? fail(rangeError) : set(value - 1))}
        >
          <Icon name="minus" />
        </button>
        <div className="stepper__value" ref={valueBox}>
          <input
            ref={inputRef}
            className="stepper__input"
            id={`${id}-input`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-label={`${label}${unit ? `, 단위 ${unit}` : ''}`}
            aria-describedby={`${id}-range ${id}-err`}
            aria-invalid={shownError ? true : undefined}
            value={draft}
            style={{ width: `${Math.max(2, String(max).length) + 0.6}ch` }}
            onChange={(e) => setDraft(e.target.value.replace(/[^0-9.-]/g, '').slice(0, 3))}
            onBlur={() => {
              if (draft !== String(value)) set(draft)
              // 잘못 넣어 원래 값으로 돌아간 뒤 같은 값을 다시 넣음 = 맞는 값 → 내 오류 글을 지움 (GAP-12)
              else if (ownError) setOwnError(null)
            }}
            onKeyDown={onKeyDown}
          />
          <span className="stepper__unit" aria-hidden="true">
            {unit}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-round"
          aria-label={`${label} 1 늘리기`}
          aria-disabled={atMax}
          onClick={() => (atMax ? fail(rangeError) : set(value + 1))}
        >
          <Icon name="plus" />
        </button>
      </div>
      {rangeText ? (
        <p className="stepper__range" id={`${id}-range`}>
          {rangeText}
        </p>
      ) : (
        <span id={`${id}-range`} hidden />
      )}
      <p className="error-text" id={`${id}-err`} role="alert">
        {shownError && (
          <>
            <Icon name="alert" />
            <span>{shownError}</span>
          </>
        )}
      </p>
    </mp-stepper>
  )
}
