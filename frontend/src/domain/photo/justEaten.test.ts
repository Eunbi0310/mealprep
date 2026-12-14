import { describe, expect, it } from 'vitest'
import type { SnapshotContainer } from '@/domain/plan/types'
import { justEatenOf } from './justEaten'

const box = (containerId: number, status: SnapshotContainer['status'], checkedDate: string | null) =>
  ({ containerId, mealDayOrder: containerId, status, checkedDate, menu: null }) as SnapshotContainer

describe('10 방금 먹은 통', () => {
  it('오늘 체크한 가장 나중 통이 먹음이면 그 통', () => {
    expect(justEatenOf([box(1, 'EATEN', '2026-12-11'), box(2, 'EATEN', '2026-12-12'), box(3, 'UNDECIDED', null)], '2026-12-12')?.containerId).toBe(2)
  })
  it('오늘 마지막 체크가 못 먹음이면 사진 줄 없음', () => {
    expect(justEatenOf([box(2, 'EATEN', '2026-12-12'), box(3, 'NOT_EATEN', '2026-12-12')], '2026-12-12')).toBeNull()
  })
  it('어제 먹은 통은 다음 날 줄이 사라짐', () => {
    expect(justEatenOf([box(1, 'EATEN', '2026-12-11')], '2026-12-12')).toBeNull()
  })
})
