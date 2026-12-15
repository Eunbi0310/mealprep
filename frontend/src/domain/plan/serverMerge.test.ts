import { describe, expect, it } from 'vitest'
import { mergeApplied } from './serverMerge'
import type { PendingChange, TodayResponse } from './types'

const base: TodayResponse = {
  status: 'IN_PROGRESS',
  planId: 7,
  returnContainers: [],
  appNotices: [],
  plan: {
    planId: 7,
    status: 'IN_PROGRESS',
    mealDates: ['2026-12-09', '2026-12-10'],
    myMenus: [],
    containers: [
      { containerId: 1, mealDayOrder: 1, status: 'EATEN', checkedDate: '2026-12-09', challengePhotoId: null, menu: null },
      { containerId: 2, mealDayOrder: 2, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
    ],
  },
}

const eat2: PendingChange = {
  kind: 'statusChange',
  planId: 7,
  containerId: 2,
  body: { newStatus: 'EATEN', method: 'AT_THE_TIME', swapped: false, pressedAt: '2026-12-10T12:00:00+09:00' },
}
const progress = { madeCount: 2, eatenCount: 2, remainingCount: 0 }

describe('서버가 받은 바뀜을 사본에 맞춤', () => {
  it('처음 반영된 체크는 사본에 남기고 다시 부르지 않음', () => {
    const r = mergeApplied(base, eat2, { container: { containerId: 2, mealDayOrder: 2, status: 'EATEN' }, progress, lateCheck: false, alreadyApplied: false })
    expect(r.refetch).toBe(false)
    expect(r.today.plan?.containers[1]).toMatchObject({ status: 'EATEN', checkedDate: '2026-12-10', challengePhotoId: null })
    expect(r.today.progress).toEqual(progress)
  })

  it('이미 반영됨이면 서버 값이 다를 수 있어 다시 부름', () => {
    const r = mergeApplied(base, eat2, { container: { containerId: 2, mealDayOrder: 2, status: 'NOT_EATEN' }, progress, lateCheck: false, alreadyApplied: true })
    expect(r.refetch).toBe(true)
    expect(r.today).toBe(base)
  })

  it('통 수 고치기는 서버가 정한 통 목록으로 바꾸고 체크한 날은 그대로', () => {
    const change: PendingChange = { kind: 'adjustCount', planId: 7, body: { containerCount: 3 } }
    const r = mergeApplied(base, change, {
      containers: [
        { containerId: 1, mealDayOrder: 1, status: 'EATEN' },
        { containerId: 2, mealDayOrder: 2, status: 'UNDECIDED' },
        { containerId: 4, mealDayOrder: 2, status: 'UNDECIDED' },
      ],
      progress: { madeCount: 3, eatenCount: 1, remainingCount: 2 },
      alreadyApplied: false,
    })
    expect(r.refetch).toBe(false)
    expect(r.today.plan?.containers.map((c) => [c.containerId, c.checkedDate])).toEqual([
      [1, '2026-12-09'],
      [2, null],
      [4, null],
    ])
    expect(r.today.todayContainer?.containerId).toBe(2)
  })

  it('통 수가 요청과 다르거나 다른 판이면 다시 부름', () => {
    const change: PendingChange = { kind: 'adjustCount', planId: 7, body: { containerCount: 4 } }
    const res = { containers: [], progress, alreadyApplied: false }
    expect(mergeApplied(base, change, res).refetch).toBe(true)
    expect(mergeApplied(base, { ...eat2, planId: 8 }, { container: { containerId: 2, mealDayOrder: 2, status: 'EATEN' }, progress, lateCheck: false, alreadyApplied: false }).refetch).toBe(true)
  })
})
