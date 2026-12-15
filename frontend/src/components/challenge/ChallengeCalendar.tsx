/**
 * 27 챌린지 달력 (G-3, P39): 날마다 먹은 사람 얼굴 최대 3개 + 나머지 숫자, 날을 누르면 아래 창에 사람별 메뉴·사진
 * - 20 돌아보기 달력과 같은 틀: 달 앞·뒤 단추, 7칸 줄, 화살표 키로 칸 옮기기, 먹은 날만 눌림
 * - 챌린지 기간 안의 날은 진하게, 기간 밖이지만 먹은 날(미리 먹음·늦은 체크)도 눌림
 */
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from '@/components/common/Icon'
import { ProfileAvatar } from '@/components/common/ProfileAvatar'
import { calendarBounds, calendarRange, canMove, dayFaces, daySpoken, indexDays, initialMonth, participantMap } from '@/domain/challenge/calendar'
import type { ChallengeCalendar as CalendarData } from '@/domain/challenge/types'
import { addMonths, monthCells, monthLabelOf } from '@/domain/history/month'
import { dayOfMonth, formatDate } from '@/utils/kstDate'
import './challengeCalendar.css'

const WEEK_LABELS = ['일', '월', '화', '수', '목', '금', '토']
const FACE_PX = 18

interface ChallengeCalendarProps {
  calendar: CalendarData
  today: string
  onDay: (date: string) => void
}

export function ChallengeCalendar({ calendar, today, onDay }: ChallengeCalendarProps) {
  const labelId = useId()
  const gridRef = useRef<HTMLDivElement>(null)
  const range = useMemo(() => calendarRange(calendar), [calendar])
  const bounds = useMemo(() => calendarBounds(range), [range])
  const days = useMemo(() => indexDays(calendar), [calendar])
  const people = useMemo(() => participantMap(calendar), [calendar])
  const [picked, setPicked] = useState<string | null>(null)
  // 고른 달이 범위 밖이 되면(값이 바뀐 뒤) 가까운 달로 맞춤
  const month = picked && picked >= bounds.min && picked <= bounds.max ? picked : initialMonth(range, today)

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 7 : e.key === 'ArrowUp' ? -7 : 0
    if (!delta) return
    const all = Array.from(gridRef.current?.querySelectorAll<HTMLButtonElement>('.ccal-day:not(:disabled)') ?? [])
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    if (at < 0) return
    e.preventDefault()
    all[Math.max(0, Math.min(all.length - 1, at + delta))]?.focus()
  }

  return (
    <section className="cal-card card-hero ccal" aria-labelledby={labelId} data-testid="challenge-calendar">
      <div className="ccal__head">
        <button type="button" className="ccal__nav" aria-label="이전 달" disabled={!canMove(month, bounds, -1)} onClick={() => setPicked(addMonths(month, -1))}>
          <Icon name="chevronLeft" />
        </button>
        <p className="month" id={labelId} aria-live="polite">
          {monthLabelOf(month)}
        </p>
        <button type="button" className="ccal__nav" aria-label="다음 달" disabled={!canMove(month, bounds, 1)} onClick={() => setPicked(addMonths(month, 1))}>
          <Icon name="chevronRight" />
        </button>
      </div>
      <div className="cal-grid ccal__grid" role="group" aria-labelledby={labelId} ref={gridRef} onKeyDown={onKeyDown}>
        {WEEK_LABELS.map((w) => (
          <span className="cal-week" aria-hidden="true" key={w}>
            {w}
          </span>
        ))}
        {monthCells(month).map((cell) => {
          if (cell.kind === 'blank') return <span className="ccal-blank" aria-hidden="true" key={cell.key} />
          const date = cell.date
          const day = days.get(date)
          const inPeriod = date >= calendar.startDate && date <= calendar.endDate
          const todayCls = date === today ? ' is-today' : ''
          if (day) {
            const { shown, more } = dayFaces(day, people)
            return (
              <button type="button" className={`ccal-day has-eaten${inPeriod ? '' : ' is-outside'}${todayCls}`} key={date} aria-label={daySpoken(date, day, people)} onClick={() => onDay(date)}>
                <span className="ccal-day__num" aria-hidden="true">
                  {dayOfMonth(date)}
                </span>
                <span className="profile-stack" aria-hidden="true">
                  {shown.map((p) => (
                    <ProfileAvatar key={p.participationId} profile={p.profile} nickname={p.nickname} size={FACE_PX} />
                  ))}
                  {more > 0 && <span className="profile-stack__more">+{more}</span>}
                </span>
              </button>
            )
          }
          return (
            <button type="button" className={`ccal-day${inPeriod ? ' is-period' : ' is-outside'}${todayCls}`} key={date} disabled>
              <span className="sr-only">{`${formatDate(date, { weekday: true })}${date > today ? ', 아직 오지 않은 날' : ', 먹은 기록 없음'}`}</span>
              <span className="ccal-day__num" aria-hidden="true">
                {dayOfMonth(date)}
              </span>
            </button>
          )
        })}
      </div>
      <p className="legend" aria-hidden="true">
        <span>
          <i className="dot is-record" />
          먹은 사람 얼굴 (누르면 메뉴·사진)
        </span>
      </p>
    </section>
  )
}
