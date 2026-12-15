import { describe, expect, it } from 'vitest'
import { calendarBounds, calendarRange, canMove, dayFaces, daySpoken, indexDays, initialMonth, participantMap } from './calendar'
import type { ChallengeCalendar } from './types'

const p = (id: number, nickname: string) => ({ participationId: id, nickname, isMe: id === 1, profile: { avatarKey: null, photoId: null } })
const meal = { menuName: '제육볶음', menuImageKey: null, photoId: null }
const cal: ChallengeCalendar = {
  challengeId: 31,
  startDate: '2027-02-01',
  endDate: '2027-02-07',
  participants: [p(1, '도시락왕'), p(2, '밥심'), p(3, '새내기'), p(4, '넷째'), p(5, '다섯째')],
  days: [
    { date: '2027-02-01', eatenCount: 5, people: [1, 2, 3, 4, 5].map((id) => ({ participationId: id, meals: [meal] })) },
    { date: '2027-02-02', eatenCount: 1, people: [{ participationId: 2, meals: [meal] }] },
  ],
}

describe('calendarRange (D-77: 기간 밖 날짜도 그림)', () => {
  it('days가 기간 안이면 기간 그대로', () => {
    expect(calendarRange(cal)).toEqual({ start: '2027-02-01', end: '2027-02-07' })
  })
  it('시작 전날 미리 먹음 · 끝 뒤 늦은 체크는 범위를 넓힘 (TC-152)', () => {
    const wide = { ...cal, days: [{ date: '2027-01-31', eatenCount: 1, people: [{ participationId: 1, meals: [meal] }] }, ...cal.days, { date: '2027-02-09', eatenCount: 1, people: [{ participationId: 1, meals: [meal] }] }] }
    expect(calendarRange(wide)).toEqual({ start: '2027-01-31', end: '2027-02-09' })
    expect(calendarBounds(calendarRange(wide))).toEqual({ min: '2027-01-01', max: '2027-02-01' })
  })
  it('먹은 날이 없어도(빈 목록) 기간은 그려짐', () => {
    expect(calendarRange({ ...cal, days: [] })).toEqual({ start: '2027-02-01', end: '2027-02-07' })
  })
})

describe('initialMonth', () => {
  const range = { start: '2027-01-30', end: '2027-02-05' }
  it('오늘이 범위 안이면 오늘 달, 앞이면 첫 달, 뒤면 마지막 달', () => {
    expect(initialMonth(range, '2027-02-03')).toBe('2027-02-01')
    expect(initialMonth(range, '2026-12-15')).toBe('2027-01-01')
    expect(initialMonth(range, '2027-05-01')).toBe('2027-02-01')
  })
  it('달 옮기기는 범위 달 안에서만', () => {
    const b = calendarBounds(range)
    expect(canMove('2027-01-01', b, -1)).toBe(false)
    expect(canMove('2027-01-01', b, 1)).toBe(true)
    expect(canMove('2027-02-01', b, 1)).toBe(false)
  })
})

describe('얼굴 최대 3개 + 나머지 숫자', () => {
  const people = participantMap(cal)
  const days = indexDays(cal)
  it('5명이 먹으면 3명 + 2', () => {
    const f = dayFaces(days.get('2027-02-01')!, people)
    expect(f.shown.map((x) => x.nickname)).toEqual(['도시락왕', '밥심', '새내기'])
    expect(f.more).toBe(2)
  })
  it('1명이면 숫자 없음', () => {
    expect(dayFaces(days.get('2027-02-02')!, people)).toMatchObject({ more: 0, shown: [{ nickname: '밥심' }] })
  })
  it('참여자 목록에 없는 번호는 건너뜀 (깨지지 않음)', () => {
    const f = dayFaces({ date: '2027-02-02', eatenCount: 1, people: [{ participationId: 99, meals: [meal] }] }, people)
    expect(f).toEqual({ shown: [], more: 0 })
  })
  it('닉네임이 같은 두 사람은 번호로 따로 (TC-156)', () => {
    const same = { ...cal, participants: [p(1, '밥심'), p(2, '밥심')] }
    const f = dayFaces({ date: '2027-02-01', eatenCount: 2, people: [{ participationId: 1, meals: [meal] }, { participationId: 2, meals: [meal] }] }, participantMap(same))
    expect(f.shown.map((x) => x.participationId)).toEqual([1, 2])
  })
})

describe('화면 읽기', () => {
  it('날짜 · 사람 · 통 수', () => {
    const s = daySpoken('2027-02-01', cal.days[0], participantMap(cal))
    expect(s).toContain('도시락왕·밥심·새내기 외 2명님이 5통 먹음, 눌러서 보기')
  })
})
