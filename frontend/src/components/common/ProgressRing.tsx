/**
 * 판 진행 원 그래프 (프로토타입 <mp-progress-ring>)
 * - 먹은 통 ÷ 만든 통, 12시에서 시계 방향. 88 · 64는 가운데 %, 40은 가운데 글자 없음
 * - 처음 600ms(카드 나타남 안이면 300ms 늦게) · 늘면 400ms · 줄면 300ms. 움직임 줄이기 때는 바로
 * - 숨은 자리에서 처음 그려지면 보일 때 차오름 (IntersectionObserver)
 * - label: 옆에 "5통 중 3통 먹음" · silent: 화면 읽기 글자를 넣지 않음 (곁 글자가 같은 숫자를 말할 때)
 */
import { useLayoutEffect, useRef } from 'react'
import { prefersReducedMotion } from '@/utils/motion'

const STROKE: Record<RingSize, number> = { 88: 8, 64: 6, 40: 4 }
const DURATION = { open: 600, grow: 400, shrink: 300, appearDelay: 300 } as const
const EASE = 'cubic-bezier(.22, 1, .36, 1)'

export type RingSize = 88 | 64 | 40

interface ProgressRingProps {
  eaten: number
  total: number
  size?: RingSize
  tone?: 'dark' | 'light'
  label?: boolean
  silent?: boolean
  hidden?: boolean
}

export function ProgressRing({ eaten, total, size = 64, tone = 'dark', label, silent, hidden }: ProgressRingProps) {
  const arcRef = useRef<SVGCircleElement>(null)
  const hostRef = useRef<HTMLElement>(null)
  const shown = useRef<number | null>(null)
  const w = STROKE[size]
  const r = (size - w) / 2
  const c = 2 * Math.PI * r
  const h = size / 2
  const e = Math.max(0, eaten)
  const t = Math.max(0, total)
  const frac = t > 0 ? Math.min(1, e / t) : 0
  const rate = t > 0 ? Math.round((e / t) * 100) : null
  const text = `${t}통 중 ${e}통 먹음`

  useLayoutEffect(() => {
    const arc = arcRef.current
    const host = hostRef.current
    if (!arc || !host) return
    let hideTimer: number | undefined
    let io: IntersectionObserver | undefined

    const draw = () => {
      const opening = shown.current === null
      const from = opening ? 0 : (shown.current as number)
      if (!opening && from === frac) return
      shown.current = frac
      if (prefersReducedMotion() || from === frac) {
        arc.style.transition = 'none'
        arc.style.strokeDashoffset = (c * (1 - frac)).toFixed(2)
        arc.style.opacity = frac > 0 ? '1' : '0'
        return
      }
      const dur = opening ? DURATION.open : frac > from ? DURATION.grow : DURATION.shrink
      const delay = opening && host.closest('[data-appear]') ? DURATION.appearDelay : 0
      arc.style.transition = 'none'
      arc.style.strokeDashoffset = (c * (1 - from)).toFixed(2)
      arc.style.opacity = '1'
      void arc.getBoundingClientRect()
      arc.style.transition = `stroke-dashoffset ${dur}ms ${EASE} ${delay}ms`
      arc.style.strokeDashoffset = (c * (1 - frac)).toFixed(2)
      // 0으로 빠지면 둥근 끝 점이 남지 않게 숨김
      if (frac === 0) hideTimer = window.setTimeout(() => (arc.style.opacity = '0'), dur + delay)
    }

    if (shown.current === null && !host.getClientRects().length && !prefersReducedMotion() && 'IntersectionObserver' in window) {
      io = new IntersectionObserver((entries) => {
        if (entries.some((x) => x.isIntersecting)) {
          io?.disconnect()
          draw()
        }
      })
      io.observe(host)
    } else {
      draw()
    }
    return () => {
      io?.disconnect()
      window.clearTimeout(hideTimer)
    }
  }, [frac, c])

  return (
    <mp-progress-ring ref={hostRef} hidden={hidden}>
      <span className={`ring ring--${tone} is-${size}`} style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} focusable="false">
          <circle className="ring__track" cx={h} cy={h} r={r} strokeWidth={w} />
          <circle
            ref={arcRef}
            className="ring__arc"
            cx={h}
            cy={h}
            r={r}
            strokeWidth={w}
            strokeDasharray={c.toFixed(2)}
            strokeDashoffset={c.toFixed(2)}
            style={{ opacity: 0 }}
          />
        </svg>
        {size >= 64 && <span className="ring__pct">{rate === null ? '' : `${rate}%`}</span>}
      </span>
      {label && <span className="ring__label">{text}</span>}
      {!silent && (
        <span className="sr-only ring__sr">
          {label ? '' : text}
          {rate === null ? '' : `${label ? '' : ', '}${rate}퍼센트`}
        </span>
      )}
    </mp-progress-ring>
  )
}
