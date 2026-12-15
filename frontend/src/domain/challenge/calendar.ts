/**
 * 챌린지 달력 계산 (G-3, P39). 날짜는 모두 한국 날짜 "YYYY-MM-DD" 글자
 * - 그리는 범위 = 챌린지 기간 + `days` 첫·끝 날짜 (미리 먹음·늦은 체크로 기간 밖 날짜가 올 수 있음, D-77)
 * - 칸마다 먹은 사람 얼굴 최대 3개 + 나머지 숫자. 얼굴 차례는 서버가 준 people 차례 그대로
 * - 달 옮기기·칸 계산은 20 돌아보기 달력과 같은 `domain/history/month`를 씀
 */
import { addMonths, monthStartOf, type MonthBounds } from '@/domain/history/month'
import { formatDate } from '@/utils/kstDate'
import type { ChallengeCalendar, ChallengeCalendarDay, ChallengeCalendarParticipant } from './types'

/** 칸에 보이는 얼굴 수 (넘으면 "+n") */
export const CALENDAR_FACE_MAX = 3

export interface CalendarRange {
  start: string
  end: string
}

export function calendarRange(cal: Pick<ChallengeCalendar, 'startDate' | 'endDate' | 'days'>): CalendarRange {
  let start = cal.startDate
  let end = cal.endDate
  for (const d of cal.days) {
    if (d.date < start) start = d.date
    if (d.date > end) end = d.date
  }
  return { start, end }
}

/** 달 옮기기 한계: 그리는 범위가 걸친 첫 달 ~ 마지막 달 */
export function calendarBounds(range: CalendarRange): MonthBounds {
  return { min: monthStartOf(range.start), max: monthStartOf(range.end) }
}

/** 처음 보일 달: 오늘이 범위 안이면 오늘 달, 범위 앞이면 첫 달, 뒤면 마지막 달 */
export function initialMonth(range: CalendarRange, today: string): string {
  const b = calendarBounds(range)
  const m = monthStartOf(today)
  return m < b.min ? b.min : m > b.max ? b.max : m
}

export function indexDays(cal: Pick<ChallengeCalendar, 'days'>): ReadonlyMap<string, ChallengeCalendarDay> {
  return new Map(cal.days.map((d) => [d.date, d]))
}

export function participantMap(cal: Pick<ChallengeCalendar, 'participants'>): ReadonlyMap<number, ChallengeCalendarParticipant> {
  return new Map(cal.participants.map((p) => [p.participationId, p]))
}

export interface DayFaces {
  /** 칸에 보일 사람 (최대 CALENDAR_FACE_MAX) */
  shown: ChallengeCalendarParticipant[]
  /** 못 보인 사람 수 */
  more: number
}

/** 그날 먹은 사람 얼굴: 참여자 목록에 없는 번호는 건너뜀 (서버는 항상 넣어 주지만 화면은 깨지지 않게) */
export function dayFaces(day: ChallengeCalendarDay, people: ReadonlyMap<number, ChallengeCalendarParticipant>): DayFaces {
  const all = day.people.map((p) => people.get(p.participationId)).filter((p): p is ChallengeCalendarParticipant => !!p)
  return { shown: all.slice(0, CALENDAR_FACE_MAX), more: Math.max(0, all.length - CALENDAR_FACE_MAX) }
}

/** 칸 화면 읽기: "12월 3일 목요일, 지민·하은님 외 1명이 4통 먹음, 눌러서 보기" */
export function daySpoken(date: string, day: ChallengeCalendarDay, people: ReadonlyMap<number, ChallengeCalendarParticipant>): string {
  const names = day.people.map((p) => people.get(p.participationId)?.nickname).filter((n): n is string => !!n)
  const shown = names.slice(0, CALENDAR_FACE_MAX).join('·')
  const rest = names.length - CALENDAR_FACE_MAX
  const who = rest > 0 ? `${shown} 외 ${rest}명` : shown
  return `${formatDate(date, { weekday: true })}, ${who ? `${who}님이 ` : ''}${day.eatenCount}통 먹음, 눌러서 보기`
}

/** 달 앞뒤 단추 쓸 수 있는지 */
export function canMove(month: string, bounds: MonthBounds, delta: -1 | 1): boolean {
  const next = addMonths(month, delta)
  return next >= bounds.min && next <= bounds.max
}
