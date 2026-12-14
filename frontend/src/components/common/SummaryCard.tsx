/**
 * 요약 카드 (프로토타입 <mp-summary-card>, 10 · 17 · 20)
 * - plan 모드: "이번 판 · 기간", "3 / 5통 먹음", 통 칸, "먹음 3 · 못 먹음 0 · 남은 통 2개"
 *   ended(판 끝, 10 상태 G): 끝 줄을 "체크 안 된 통 2개"로 (아래 판 끝 카드와 같은 말, 제품 검증 1차 M3)
 * - result 모드: "5통 중", "4 통 먹음"(unit="total"이면 "4 / 5통 먹음"), "먹음 4 · 못 먹음 1"
 * - ring: % 글자 자리에 원 그래프 · countUp: 숫자가 0부터 올라감 (17)
 * - 화면 읽기는 한 줄 요약만 읽고 모양 부분은 건너뜀
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { speakStats, undecidedLabel, type PlanStats } from '@/domain/plan/planView'
import { prefersReducedMotion } from '@/utils/motion'
import { BoxStrip, type BoxCell } from './BoxStrip'
import { ProgressRing, type RingSize } from './ProgressRing'

const COUNT_UP_MS = 600

interface SummaryCardProps {
  stats: PlanStats
  cells: readonly BoxCell[]
  mode?: 'plan' | 'result'
  /** 위 줄 글자 (기본: plan "이번 판 · 기간", result "n통 중") */
  heading?: string
  size?: 'xl' | 'l' | 'm'
  unit?: 'total'
  ring?: RingSize
  countUp?: boolean
  /** 판이 끝남 (plan 모드): 안 정한 통을 "남은 통" 대신 "체크 안 된 통"으로 */
  ended?: boolean
  /** 짙은 카드 맨 아래에 더 놓을 것 (17 · 20 "이번 판 메뉴" 그림 줄 등, 꾸밈) */
  children?: ReactNode
}

export function SummaryCard({ stats, cells, mode = 'plan', heading, size, unit, ring, countUp, ended, children }: SummaryCardProps) {
  const isResult = mode === 'result'
  const bigRef = useRef<HTMLSpanElement>(null)
  const prevEaten = useRef(stats.eaten)
  // countUp: 처음 한 번만 0부터 올라감 (움직임 줄이기 때는 바로 값)
  const [counting, setCounting] = useState(() => !!countUp && !prefersReducedMotion())
  const [countValue, setCountValue] = useState(0)

  useEffect(() => {
    const el = bigRef.current
    if (!el) return
    if (prevEaten.current !== stats.eaten) {
      el.classList.remove('is-pop')
      void el.offsetWidth
      el.classList.add('is-pop')
      prevEaten.current = stats.eaten
    }
  }, [stats.eaten])

  useEffect(() => {
    if (!counting) return
    const target = stats.eaten
    let start: number | null = null
    let frame = 0
    const step = (t: number) => {
      if (start === null) start = t
      const k = Math.min(1, (t - start) / COUNT_UP_MS)
      setCountValue(Math.round(target * k))
      if (k < 1) frame = requestAnimationFrame(step)
      else setCounting(false)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [counting, stats.eaten])

  const sizeClass = size ?? (isResult ? 'xl' : 'l')
  const counts = isResult
    ? `먹음 ${stats.eaten} · 못 먹음 ${stats.notEaten}${stats.undecided ? ` · 안 정함 ${stats.undecided}` : ''}`
    : `먹음 ${stats.eaten} · 못 먹음 ${stats.notEaten} · ${undecidedLabel(!!ended)} ${stats.undecided}개`
  const speak = `${isResult ? '이번 판 결과, ' : '이번 판, '}${speakStats(isResult ? { ...stats, undecided: 0 } : stats, { ended })}${
    stats.spoiled ? `, 상해서 버림 ${stats.spoiled}통` : ''
  }`
  const unitText = isResult && unit !== 'total' ? '통 먹음' : `/ ${stats.made}통 먹음`

  return (
    <mp-summary-card>
      <section className="card-dark on-dark" aria-label={isResult ? '이번 판 결과' : '이번 판 요약'}>
        <p className="sr-only">{speak}</p>
        <div aria-hidden="true">
          <p className="summary__title">{heading ?? (isResult ? `${stats.made}통 중` : '이번 판')}</p>
          <div className="summary__nums">
            <span ref={bigRef} className={`summary__big is-${sizeClass}`}>
              {counting ? countValue : stats.eaten}
            </span>
            <span className="summary__unit">{unitText}</span>
            {ring ? (
              <span className="summary__ring">
                <ProgressRing eaten={stats.eaten} total={stats.made} size={ring} tone="dark" silent />
              </span>
            ) : (
              <span className="summary__pct">{stats.rate === null ? '' : `${stats.rate}%`}</span>
            )}
          </div>
          <BoxStrip cells={cells} />
          <p className="summary__counts">{counts}</p>
          {stats.spoiled > 0 && <p className="summary__counts">안전한 버림 {stats.spoiled}통</p>}
          {children}
        </div>
      </section>
    </mp-summary-card>
  )
}
