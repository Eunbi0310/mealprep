import { describe, expect, it } from 'vitest'
import { validateContainerCount, suggestedMoreCount } from './containerCount'
import {
  applyChange,
  applyPending,
  nextContainerOf,
  overlayToday,
  recordsOn,
  reviewReadyOf,
  speakStats,
  statsOf,
  todayContainerOf,
  todayPhaseOf,
} from './planView'
import type { PendingChange, PlanSnapshot, SnapshotContainer, TodayResponse } from './types'

const DAYS = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']

function c(containerId: number, status: SnapshotContainer['status'], checkedDate: string | null = null): SnapshotContainer {
  return { containerId, mealDayOrder: Math.min(containerId, 5), status, checkedDate, challengePhotoId: null, menu: null }
}

function plan(containers: SnapshotContainer[], status: PlanSnapshot['status'] = 'IN_PROGRESS'): PlanSnapshot {
  return { planId: 7, status, mealDates: DAYS, containers, myMenus: [] }
}

function today(p: PlanSnapshot | null, status: TodayResponse['status'] = 'IN_PROGRESS'): TodayResponse {
  return { status, planId: p?.planId ?? null, plan: p, returnContainers: [], appNotices: [] }
}

const eat = (containerId: number, pressedAt = '2026-12-12T12:30:00+09:00'): PendingChange => ({
  kind: 'statusChange',
  planId: 7,
  containerId,
  body: { newStatus: 'EATEN', method: 'AT_THE_TIME', swapped: false, pressedAt },
})

describe('판 숫자 셈', () => {
  it('완료율은 먹은 통 ÷ 만든 통을 반올림, 만든 통 0이면 null', () => {
    const s = statsOf([c(1, 'EATEN'), c(2, 'EATEN'), c(3, 'NOT_EATEN')])
    expect(s).toMatchObject({ made: 3, eaten: 2, notEaten: 1, undecided: 0, checked: 3, rate: 67 })
    expect(statsOf([]).rate).toBeNull()
  })

  it('오늘의 통은 번호가 가장 작은 안 정함 통, 다음 통은 그다음 안 정함 통', () => {
    const list = [c(4, 'UNDECIDED'), c(1, 'EATEN'), c(3, 'UNDECIDED'), c(2, 'NOT_EATEN')]
    expect(todayContainerOf(list)?.containerId).toBe(3)
    expect(nextContainerOf(list)?.containerId).toBe(4)
    expect(nextContainerOf([c(1, 'EATEN'), c(2, 'UNDECIDED')])).toBeNull()
    expect(todayContainerOf([c(1, 'EATEN')])).toBeNull()
  })

  it('화면 읽기 한 줄', () => {
    expect(speakStats(statsOf([c(1, 'EATEN'), c(2, 'UNDECIDED')]))).toBe('2통 중 1통 먹음, 50퍼센트, 남은 통 1개')
  })
})

describe('기기 먼저 반영 (보낼 목록 얹기)', () => {
  it('먹음은 누른 시각의 한국 날짜를 체크한 날로 남김', () => {
    const p = applyChange(plan([c(1, 'UNDECIDED')]), eat(1, '2026-12-12T15:10:00Z'))
    expect(p.containers[0]).toMatchObject({ status: 'EATEN', checkedDate: '2026-12-13' })
  })

  it('되돌리기(안 정함)는 체크한 날을 지움', () => {
    const undo: PendingChange = {
      kind: 'statusChange',
      planId: 7,
      containerId: 1,
      body: { newStatus: 'UNDECIDED', method: 'CORRECTION', swapped: false, pressedAt: '2026-12-12T12:31:00+09:00' },
    }
    const p = applyPending(plan([c(1, 'UNDECIDED')]), [eat(1), undo])
    expect(p.containers[0]).toMatchObject({ status: 'UNDECIDED', checkedDate: null })
  })

  it('다른 판의 바뀜은 얹지 않음', () => {
    const other: PendingChange = { ...eat(1), planId: 99 }
    expect(applyChange(plan([c(1, 'UNDECIDED')]), other).containers[0].status).toBe('UNDECIDED')
  })

  it('통 수 늘림은 가장 큰 번호 + 1부터 안 정함으로 붙임', () => {
    const p = applyChange(plan([c(1, 'EATEN'), c(3, 'EATEN')]), {
      kind: 'adjustCount',
      planId: 7,
      body: { containerCount: 4 },
    })
    expect(p.containers.map((x) => [x.containerId, x.status, x.mealDayOrder])).toEqual([
      [1, 'EATEN', 1],
      [3, 'EATEN', 3],
      [4, 'UNDECIDED', 5],
      [5, 'UNDECIDED', 5],
    ])
  })

  it('통 수 줄임은 안 정함 통 가운데 번호가 큰 것부터 빼고, 체크한 통은 빼지 않음', () => {
    const base = plan([c(1, 'UNDECIDED'), c(2, 'EATEN'), c(3, 'UNDECIDED'), c(4, 'EATEN')])
    expect(applyChange(base, { kind: 'adjustCount', planId: 7, body: { containerCount: 3 } }).containers.map((x) => x.containerId)).toEqual([1, 2, 4])
    expect(applyChange(base, { kind: 'adjustCount', planId: 7, body: { containerCount: 1 } }).containers.map((x) => x.containerId)).toEqual([2, 4])
  })

  it('P01 응답에 얹으면 진행 현황·오늘의 통을 사본에서 다시 셈', () => {
    const t = overlayToday(today(plan([c(1, 'EATEN'), c(2, 'UNDECIDED'), c(3, 'UNDECIDED')])), [eat(2)])
    expect(t.progress).toEqual({ madeCount: 3, eatenCount: 2, remainingCount: 1 })
    expect(t.todayContainer?.containerId).toBe(3)
  })

  it('그날 기록은 정한 통만', () => {
    const list = [c(1, 'EATEN', '2026-12-09'), c(2, 'NOT_EATEN', '2026-12-09'), c(3, 'UNDECIDED')]
    expect(recordsOn(list, '2026-12-09').map((x) => x.containerId)).toEqual([1, 2])
  })
})

describe('판 끝 입구와 화면 단계', () => {
  it('진행 중이고 남은 통이 있으며 기간 안이면 상태 A', () => {
    const t = today(plan([c(1, 'EATEN'), c(2, 'UNDECIDED')]))
    expect(reviewReadyOf(t, '2026-12-12')).toBeNull()
    expect(todayPhaseOf(t, '2026-12-12')).toBe('active')
  })

  it('마지막 먹을 날 당일은 아직 기간 안 (경계), 다음 날부터 기간 끝', () => {
    const t = today(plan([c(1, 'EATEN'), c(2, 'UNDECIDED')]))
    expect(reviewReadyOf(t, '2026-12-13')).toBeNull()
    expect(reviewReadyOf(t, '2026-12-14')).toMatchObject({ kind: 'period-over', periodOver: true, inPeriod: false })
  })

  it('기간 안에 모두 정함: 다 먹음 / 다 정함 구분, 12로 가는 길 남김', () => {
    expect(reviewReadyOf(today(plan([c(1, 'EATEN'), c(2, 'EATEN')])), '2026-12-12')).toMatchObject({ kind: 'all-eaten', inPeriod: true })
    expect(reviewReadyOf(today(plan([c(1, 'EATEN'), c(2, 'NOT_EATEN')])), '2026-12-12')).toMatchObject({ kind: 'all-decided' })
  })

  it('서버가 판 끝(ENDED)이라 하면 늘 입구, 통 기록 없는 판은 no-record', () => {
    expect(reviewReadyOf(today(plan([c(1, 'UNDECIDED')], 'ENDED'), 'ENDED'), '2026-12-12')?.kind).toBe('period-over')
    expect(reviewReadyOf(today(plan([], 'ENDED'), 'ENDED'), '2026-12-14')?.kind).toBe('no-record')
  })

  it('판 없음 · 통 기록 전', () => {
    expect(todayPhaseOf(today(null, 'NO_PLAN'), '2026-12-12')).toBe('none')
    expect(todayPhaseOf(today(plan([], 'BEFORE_RECORD'), 'BEFORE_RECORD'), '2026-12-12')).toBe('before-record')
  })
})

describe('만든 통 수 검사', () => {
  const range = { min: 1, max: 28 }
  it('범위 밖·정수 아님·체크한 통보다 적음', () => {
    expect(validateContainerCount(0, range, 0)).toBe('1통부터 28통까지 넣을 수 있어요')
    expect(validateContainerCount(29, range, 0)).toBe('1통부터 28통까지 넣을 수 있어요')
    expect(validateContainerCount(2.5, range, 0)).toBe('1통부터 28통까지 넣을 수 있어요')
    expect(validateContainerCount(2, range, 3)).toBe('이미 체크한 3통보다 적게는 못 줄여요')
    expect(validateContainerCount(3, range, 3)).toBeNull()
  })
  it('더 만들었어요 처음 값은 +1, 끝 값을 넘지 않음', () => {
    expect(suggestedMoreCount(5, range)).toBe(6)
    expect(suggestedMoreCount(28, range)).toBe(28)
  })
})
