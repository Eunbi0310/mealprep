/**
 * 20 돌아보기 달력 계산 (F-3, 날짜는 모두 한국 날짜 "YYYY-MM-DD" 글자)
 * - 한 달씩 보이고 앞뒤로 옮김. 첫 판을 시작한 달 앞으로는 못 가고, 이번 달 뒤로도 못 감
 * - 달력 칸은 그 달 날짜만 채우고 앞뒤는 빈칸 (02 · 13과 같은 7칸 줄)
 */
import { addDays, weekStart } from '@/utils/kstDate'

/** 그 달 1일 "YYYY-MM-01" */
export function monthStartOf(iso: string): string {
  return `${iso.slice(0, 7)}-01`
}

/** 달 옮기기 (month는 1일 글자) */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const index = y * 12 + (m - 1) + n
  const year = Math.floor(index / 12)
  const mon = (index % 12) + 1
  return `${String(year).padStart(4, '0')}-${String(mon).padStart(2, '0')}-01`
}

/** 그 달 마지막 날 */
export function monthEndOf(month: string): string {
  return addDays(addMonths(month, 1), -1)
}

/** "2026년 12월" */
export function monthLabelOf(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${y}년 ${m}월`
}

export interface MonthBounds {
  /** 갈 수 있는 가장 이른 달 (첫 판을 시작한 달, 판이 없으면 이번 달) */
  min: string
  /** 갈 수 있는 가장 늦은 달 (이번 달) */
  max: string
}

export function monthBounds(today: string, firstPlanStartDate: string | null | undefined): MonthBounds {
  const max = monthStartOf(today)
  const min = firstPlanStartDate && firstPlanStartDate < today ? monthStartOf(firstPlanStartDate) : max
  return { min, max }
}

export type MonthCell = { kind: 'blank'; key: string } | { kind: 'day'; date: string }

/** 달 달력 칸 (일요일 시작, 그 달 밖은 빈칸) */
export function monthCells(month: string): MonthCell[] {
  const last = monthEndOf(month)
  const cells: MonthCell[] = []
  for (let d = weekStart(month); d <= addDays(weekStart(last), 6); d = addDays(d, 1)) {
    cells.push(d < month || d > last ? { kind: 'blank', key: d } : { kind: 'day', date: d })
  }
  return cells
}

export interface DayContainerLite {
  planId: number
  containerId: number
  status: string
}

/** 그날 먹은 통 수 */
export function eatenCountOf(containers: readonly DayContainerLite[]): number {
  return containers.filter((c) => c.status === 'EATEN').length
}

/** 사진 키 `${planId}:${containerId}` (기기 사진 찾기) */
export function photoLookupKey(planId: number, containerId: number): string {
  return `${planId}:${containerId}`
}
