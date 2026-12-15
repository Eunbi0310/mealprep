/**
 * 20 돌아보기 달력 (F-3)
 * - 02 · 13 달력 날 칸 규칙을 그대로 씀: 기록 있는 날 = 연한 회색 원 + 눌러서 그날 기록, 기록 없는 날 = 흐림 + 누를 수 없음
 * - 기록 있는 날은 먹은 통 수를 작게 보이고, 사진이 있는 날은 사진 한 장을 칸 안에 작게 깔아 보임
 * - 달 앞 · 뒤 단추. 첫 판을 시작한 달 앞, 이번 달 뒤로는 못 감 (단추가 흐려지고 눌리지 않음)
 */
import { useId, useRef, type KeyboardEvent } from 'react'
import { Icon } from '@/components/common/Icon'
import { PhotoImage } from '@/components/photo/PhotoImage'
import { addMonths, monthCells, monthLabelOf, type MonthBounds } from '@/domain/history/month'
import { dayOfMonth, formatDate } from '@/utils/kstDate'

const WEEK_LABELS = ['일', '월', '화', '수', '목', '금', '토']

export interface DayMark {
  eaten: number
  /** 칸에 깔 작은 사진 (기기 사진 또는 반 사진) */
  photo: Blob | null
}

interface HistoryCalendarProps {
  month: string
  bounds: MonthBounds
  today: string
  recorded: ReadonlySet<string>
  marks: ReadonlyMap<string, DayMark>
  loading: boolean
  onMonth: (month: string) => void
  onDay: (date: string) => void
}

export function HistoryCalendar({ month, bounds, today, recorded, marks, loading, onMonth, onDay }: HistoryCalendarProps) {
  const labelId = useId()
  const gridRef = useRef<HTMLDivElement>(null)
  const canPrev = month > bounds.min
  const canNext = month < bounds.max

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 7 : e.key === 'ArrowUp' ? -7 : 0
    if (!delta) return
    const all = Array.from(gridRef.current?.querySelectorAll<HTMLButtonElement>('.cal-day:not(:disabled)') ?? [])
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    if (at < 0) return
    e.preventDefault()
    all[Math.max(0, Math.min(all.length - 1, at + (Math.abs(delta) === 7 ? delta : delta)))]?.focus()
  }

  return (
    <section className="cal-card card-hero history-cal" aria-labelledby={labelId} aria-busy={loading || undefined}>
      <div className="history-cal__head">
        <button
          type="button"
          className="history-cal__nav"
          aria-label="이전 달"
          disabled={!canPrev}
          onClick={() => onMonth(addMonths(month, -1))}
        >
          <Icon name="chevronLeft" />
        </button>
        <p className="month" id={labelId} aria-live="polite">
          {monthLabelOf(month)}
        </p>
        <button
          type="button"
          className="history-cal__nav"
          aria-label="다음 달"
          disabled={!canNext}
          onClick={() => onMonth(addMonths(month, 1))}
        >
          <Icon name="chevronRight" />
        </button>
      </div>
      <div className="cal-grid" role="group" aria-labelledby={labelId} ref={gridRef} onKeyDown={onKeyDown}>
        {WEEK_LABELS.map((w) => (
          <span className="cal-week" aria-hidden="true" key={w}>
            {w}
          </span>
        ))}
        {monthCells(month).map((cell) => {
          if (cell.kind === 'blank') return <span className="cal-blank" aria-hidden="true" key={cell.key} />
          const date = cell.date
          const label = formatDate(date, { weekday: false })
          const num = dayOfMonth(date)
          const mark = marks.get(date)
          if (recorded.has(date)) {
            const eaten = mark?.eaten
            const spoken = `${label}, ${eaten === undefined ? '기록 있음' : `${eaten}통 먹음`}${mark?.photo ? ', 사진 있음' : ''}, 눌러서 기록 보기`
            return (
              <button
                type="button"
                className={`cal-day has-record history-day${date === today ? ' is-today' : ''}`}
                key={date}
                aria-label={spoken}
                onClick={() => onDay(date)}
              >
                {mark?.photo && <PhotoImage blob={mark.photo} alt="" className="history-day__photo" width={48} height={48} />}
                <span className="history-day__num" aria-hidden="true">
                  {num}
                </span>
                {eaten !== undefined && eaten > 0 && (
                  <span className="history-day__eaten" aria-hidden="true">
                    {eaten}
                  </span>
                )}
              </button>
            )
          }
          return (
            <button type="button" className={`cal-day is-empty-past${date === today ? ' is-today' : ''}`} key={date} disabled>
              <span className="sr-only">{`${label}${date > today ? ', 아직 오지 않은 날' : ', 기록 없음'}`}</span>
              <span aria-hidden="true">{num}</span>
            </button>
          )
        })}
      </div>
      <p className="legend" aria-hidden="true">
        <span>
          <i className="dot is-record" />
          기록 보기
        </span>
        <span>
          <i className="dot is-eaten" />
          먹은 통 수
        </span>
      </p>
    </section>
  )
}
