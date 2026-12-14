import { describe, expect, it } from 'vitest'
import {
  addDays,
  dayOfMonth,
  diffDays,
  formatDate,
  formatShort,
  kstDateOf,
  kstDateTime,
  rangeText,
  todayKst,
  weekStart,
  weekdayOf,
} from './kstDate'

describe('한국 날짜 도우미', () => {
  it('UTC 15:00 직전·직후가 한국 날짜 경계 (자정)', () => {
    expect(todayKst(new Date('2026-12-12T14:59:59Z'))).toBe('2026-12-12')
    expect(todayKst(new Date('2026-12-12T15:00:00Z'))).toBe('2026-12-13')
  })

  it('기기 시간대와 상관없이 한국 시각 글자를 +09:00으로 만듦', () => {
    expect(kstDateTime(new Date('2026-12-09T03:31:05Z'))).toBe('2026-12-09T12:31:05+09:00')
    expect(kstDateTime(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01T00:00:00+09:00')
  })

  it('다른 시간대 시각 글자의 한국 날짜', () => {
    expect(kstDateOf('2026-12-09T23:30:00+09:00')).toBe('2026-12-09')
    expect(kstDateOf('2026-12-09T15:30:00Z')).toBe('2026-12-10')
  })

  it('날 더하기·빼기는 달·해 경계를 넘음', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('날 수 차이', () => {
    expect(diffDays('2026-12-09', '2026-12-13')).toBe(4)
    expect(diffDays('2026-12-13', '2026-12-09')).toBe(-4)
    expect(diffDays('2026-12-31', '2027-01-01')).toBe(1)
  })

  it('요일·날짜 글자 (2026년 달력)', () => {
    expect(weekdayOf('2026-12-12')).toBe('토')
    expect(formatDate('2026-12-12')).toBe('12월 12일 (토)')
    expect(formatDate('2026-12-12', { weekday: false })).toBe('12월 12일')
    expect(formatShort('2026-12-09')).toBe('12/9')
    expect(dayOfMonth('2026-12-09')).toBe(9)
  })

  it('기간 글자는 처음 ~ 끝, 빈 목록은 빈 글자', () => {
    expect(rangeText(['2026-12-13', '2026-12-09', '2026-12-11'])).toBe('12월 9일 ~ 12월 13일')
    expect(rangeText([])).toBe('')
  })

  it('주 첫 칸은 일요일', () => {
    expect(weekStart('2026-12-09')).toBe('2026-12-06')
    expect(weekStart('2026-12-06')).toBe('2026-12-06')
  })
})
