import { describe, expect, it } from 'vitest'
import { addMonths, eatenCountOf, monthBounds, monthCells, monthEndOf, monthLabelOf, monthStartOf, photoLookupKey } from './month'

describe('달 계산', () => {
  it('그 달 1일 · 마지막 날 · 이름', () => {
    expect(monthStartOf('2026-12-15')).toBe('2026-12-01')
    expect(monthEndOf('2026-12-01')).toBe('2026-12-31')
    expect(monthEndOf('2027-02-01')).toBe('2027-02-28')
    expect(monthEndOf('2028-02-01')).toBe('2028-02-29')
    expect(monthLabelOf('2026-12-01')).toBe('2026년 12월')
  })

  it('달 옮기기는 해를 넘김', () => {
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01')
    expect(addMonths('2027-01-01', -1)).toBe('2026-12-01')
    expect(addMonths('2026-03-01', -3)).toBe('2025-12-01')
    expect(addMonths('2026-03-01', 0)).toBe('2026-03-01')
  })

  it('갈 수 있는 달: 첫 판 시작한 달 ~ 이번 달, 판이 없으면 이번 달만', () => {
    expect(monthBounds('2026-12-15', '2026-10-20')).toEqual({ min: '2026-10-01', max: '2026-12-01' })
    expect(monthBounds('2026-12-15', null)).toEqual({ min: '2026-12-01', max: '2026-12-01' })
    expect(monthBounds('2026-12-15', undefined)).toEqual({ min: '2026-12-01', max: '2026-12-01' })
    // 오늘 이후 시작하는 판은 이번 달 앞으로 가지 않음
    expect(monthBounds('2026-12-15', '2026-12-20')).toEqual({ min: '2026-12-01', max: '2026-12-01' })
  })
})

describe('달력 칸', () => {
  it('2026년 12월: 화요일(1일)부터 시작하니 앞 빈칸 2개, 31일 목요일 뒤 빈칸 2개, 7의 배수', () => {
    const cells = monthCells('2026-12-01')
    expect(cells.length % 7).toBe(0)
    expect(cells.slice(0, 2).every((c) => c.kind === 'blank')).toBe(true)
    expect(cells[2]).toEqual({ kind: 'day', date: '2026-12-01' })
    const days = cells.filter((c) => c.kind === 'day')
    expect(days).toHaveLength(31)
    expect(cells.at(-1)?.kind).toBe('blank')
  })

  it('일요일에 시작하는 달은 앞 빈칸이 없음 (2027년 8월 1일은 일요일)', () => {
    const cells = monthCells('2027-08-01')
    expect(cells[0]).toEqual({ kind: 'day', date: '2027-08-01' })
  })

  it('28일 달이 일요일에 시작해 토요일에 끝나면 정확히 4줄 (2026년 2월)', () => {
    expect(monthCells('2026-02-01')).toHaveLength(28)
  })
})

describe('그날 기록', () => {
  it('먹은 통 수와 사진 열쇠', () => {
    expect(eatenCountOf([{ planId: 1, containerId: 1, status: 'EATEN' }, { planId: 1, containerId: 2, status: 'NOT_EATEN' }, { planId: 1, containerId: 3, status: 'EATEN' }])).toBe(2)
    expect(eatenCountOf([])).toBe(0)
    expect(photoLookupKey(7, 3)).toBe('7:3')
  })
})
