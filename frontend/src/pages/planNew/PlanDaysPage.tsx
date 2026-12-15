/**
 * 02 먹을 날 고르기 (UFR-PREP-060 · 010 · 430, uiux 4-2)
 * - 기본: 내일부터 7일. 누르면 고름 ↔ 뺌. 0일이면 다음 흐림 + 빨강 글자, 15일째는 고르지 않고 흔들림
 * - 달력: 첫 판 시작한 주부터(가입 전이면 오늘이 든 주) 오늘 + 4주까지. 기록 있는 지난 날은 눌러서 그날 기록(P05, 보기만)
 * - 가입 전에는 서버를 부르지 않음 (범위는 화면 파일 값). 고른 날은 기기에만 둠 (둘러본 값)
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { BottomCta } from '@/components/common/BottomCta'
import { DayRecordSheet, type DayRecord } from '@/components/common/DayRecordSheet'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { CALENDAR_AHEAD_DAYS, CALENDAR_MAX_SPAN_DAYS, FIRST_PLAN_DEFAULTS } from '@/config/planDefaults'
import {
  calendarModel,
  calendarQueryRange,
  defaultMealDates,
  keepPickableDays,
  toggleMealDay,
  validateMealDays,
} from '@/domain/plan/planDraft'
import { useCalendar, useCalendarDay } from '@/hooks/useCalendar'
import { useBackFromReviewNewPlan } from '@/hooks/useReview'
import { useLoginState, usePlanGuideState } from '@/hooks/usePlanCreation'
import { useKstToday } from '@/hooks/useSession'
import { PATHS } from '@/router/screens'
import { loadPlanDraft, savePlanDraft } from '@/services/device/planDraft'
import { dayOfMonth, formatDate, rangeText } from '@/utils/kstDate'
import { replayClass } from '@/utils/motion'
import { Scene } from '@/components/common/Scene'
import './PlanNew.css'

const WEEK_LABELS = ['일', '월', '화', '수', '목', '금', '토'] as const
const SHAKE_MS = 250
const NO_MENU_NAME = '메뉴 안 붙임'

/** 화살표로 날 사이 이동 칸 수 (uiux 7-1 키보드) */
const ARROW_STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

export default function PlanDaysPage() {
  const today = useKstToday()
  const navigate = useNavigate()
  // 18 "새 판 짜기"로 왔으면 뒤로 = P22 기본 일수 (결정 D-23, 2조)
  const backFromReview = useBackFromReviewNewPlan(useLocation().state)
  const { toast, announce } = useFeedback()
  const { loggedIn } = useLoginState()
  const { ranges } = usePlanGuideState(loggedIn)
  const range = ranges.mealDays

  const q = calendarQueryRange(today, CALENDAR_AHEAD_DAYS, CALENDAR_MAX_SPAN_DAYS)
  const calendar = useCalendar(q.from, q.to, loggedIn)
  const model = useMemo(
    () => calendarModel(today, calendar.data?.firstPlanStartDate, calendar.data?.recordedDates ?? [], CALENDAR_AHEAD_DAYS),
    [today, calendar.data],
  )

  const [picked, setPicked] = useState<string[]>(() => {
    const kept = keepPickableDays(loadPlanDraft()?.mealDates ?? [], today)
    return kept.length
      ? kept
      : defaultMealDates(today, FIRST_PLAN_DEFAULTS.defaultDayCount, FIRST_PLAN_DEFAULTS.defaultFirstDayOffset)
  })
  const [error, setError] = useState<string | null>(null)
  const [recordDay, setRecordDay] = useState<string | null>(null)
  const dayQuery = useCalendarDay(recordDay)
  const gridRef = useRef<HTMLDivElement>(null)

  const records: DayRecord[] = (dayQuery.data?.containers ?? []).map((c) => ({
    containerId: c.containerId,
    menuName: c.menuName?.trim() || NO_MENU_NAME,
    status: c.status,
  }))
  const dayFailed = !!recordDay && dayQuery.isError
  useEffect(() => {
    if (dayFailed) toast('지금은 그날 기록을 볼 수 없어요')
  }, [dayFailed, toast])
  const openRecord = (d: string) => {
    if (d === recordDay) void dayQuery.refetch()
    else setRecordDay(d)
  }

  const emptyError = picked.length === 0 ? validateMealDays(picked, range) : null
  const shownError = emptyError ?? error

  const onDay = (day: string, el: HTMLElement) => {
    const r = toggleMealDay(picked, day, range)
    if (r.error) {
      setError(r.error)
      replayClass(el, 'is-shake', SHAKE_MS)
      announce(r.error)
      return
    }
    setError(null)
    setPicked(r.days)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = ARROW_STEP[e.key]
    if (!step || !gridRef.current) return
    const all = Array.from(gridRef.current.querySelectorAll<HTMLButtonElement>('.cal-day:not(:disabled)'))
    const i = all.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    e.preventDefault()
    all[Math.max(0, Math.min(all.length - 1, i + step))]?.focus()
  }

  const onNext = () => {
    const e = validateMealDays(picked, range)
    if (e) {
      setError(e)
      replayClass(gridRef.current, 'is-shake', SHAKE_MS)
      announce(e)
      return
    }
    const old = loadPlanDraft()
    // 날 수가 바뀌면 통 수 안내를 다시 셈 (uiux 4-3 "먹을 날을 바꾸고 돌아옴")
    const keep = old && old.mealDates.length === picked.length ? old.containerCount : null
    savePlanDraft({ mealDates: [...picked].sort(), containerCount: keep })
    navigate(PATHS.planCount, { state: { navDir: 'forward' } })
  }

  return (
    <>
      <AppHeader back="history" historyFallback={PATHS.start} step="1 / 2" onBackPress={backFromReview} />
      <main id="main" className="page stack-xxl">
        <Scene name="days" />
        <section>
          <h1 className="t-h1">
            이번 판에 실제로 먹을 날을
            <br />
            골라 주세요
          </h1>
          <p className="t-body1 t-sub" style={{ marginTop: 'var(--spacing-s)' }}>
            약속 있는 날은 눌러서 빼 주세요.
          </p>
        </section>
        <section className="cal-card card-hero" aria-labelledby="month-label">
          <p className="month" id="month-label">
            {model.monthLabel}
          </p>
          <div className="cal-grid" role="group" aria-labelledby="month-label" ref={gridRef} onKeyDown={onKeyDown}>
            {WEEK_LABELS.map((w) => (
              <span className="cal-week" aria-hidden="true" key={w}>
                {w}
              </span>
            ))}
            {model.cells.map((cell) => {
              if (cell.kind === 'blank') return <span className="cal-blank" aria-hidden="true" key={cell.date} />
              const label = formatDate(cell.date, { weekday: false })
              const num = dayOfMonth(cell.date)
              if (cell.kind === 'record') {
                return (
                  <button
                    type="button"
                    className="cal-day has-record"
                    key={cell.date}
                    onClick={() => openRecord(cell.date)}
                  >
                    <DayName spoken={`${label}, 기록 있음, 눌러서 기록 보기`} num={num} />
                  </button>
                )
              }
              if (cell.kind === 'empty-past') {
                return (
                  <button type="button" className="cal-day is-empty-past" key={cell.date} disabled>
                    <DayName spoken={`${label}, 기록 없음`} num={num} />
                  </button>
                )
              }
              const on = picked.includes(cell.date)
              const isToday = cell.date === today
              return (
                <button
                  type="button"
                  className={`cal-day${isToday ? ' is-today' : ''}`}
                  key={cell.date}
                  aria-pressed={on}
                  onClick={(e) => onDay(cell.date, e.currentTarget)}
                >
                  <DayName spoken={`${label}${isToday ? ', 오늘' : ''}, ${on ? '고름' : '빠짐'}`} num={num} />
                </button>
              )
            })}
          </div>
          <p className="legend" aria-hidden="true">
            <span>
              <i className="dot is-on" />
              고른 날
            </span>
            <span>
              <i className="dot" />
              빠진 날
            </span>
            {model.hasRecord && (
              <span>
                <i className="dot is-record" />
                기록 보기
              </span>
            )}
          </p>
        </section>
      </main>
      <BottomCta>
        <p className="summary-line" aria-live="polite">
          <Icon name="calendarCheck" size={16} />
          <span>{picked.length ? `고른 날 ${picked.length}일 · ${rangeText(picked)}` : '고른 날 0일'}</span>
        </p>
        <p className="error-text" role="alert">
          {shownError && (
            <>
              <Icon name="alert" />
              <span>{shownError}</span>
            </>
          )}
        </p>
        <button
          type="button"
          className="btn btn-primary"
          aria-disabled={picked.length === 0 || undefined}
          aria-describedby="next-why"
          onClick={onNext}
        >
          다음: 통 수 정하기
        </button>
        <span className="sr-only" id="next-why">
          {emptyError ? `누를 수 없음, ${emptyError}` : ''}
        </span>
      </BottomCta>
      <DayRecordSheet
        open={!!recordDay && records.length > 0}
        date={recordDay}
        records={records}
        onClose={() => setRecordDay(null)}
      />
    </>
  )
}

/**
 * 날짜 단추 글자: 보이는 숫자는 꾸밈, 화면 읽기는 "12월 13일, 고름" 한 줄
 * (aria-label로 덮으면 보이는 "13"과 읽는 이름이 어긋난다는 접근성 검사 지적, 2026-12-12)
 */
function DayName({ spoken, num }: { spoken: string; num: number | string }) {
  return (
    <>
      <span className="sr-only">{spoken}</span>
      <span aria-hidden="true">{num}</span>
    </>
  )
}
