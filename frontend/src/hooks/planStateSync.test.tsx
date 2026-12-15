/**
 * 판 상태가 바뀌면 판 짜기 쪽 조회(P03 안내 · P04 · P05 달력)를 새로 받게 표시 (GAP-13, 브라우저 시험 1회차)
 * - 판 끝(마지막 통 체크를 서버가 받음 · P01이 ENDED · 워커가 끝낸 판을 P01에서 알게 됨), P06 판 시작, 로그인 바뀜
 * - P16 탈퇴는 22가 쿼리 캐시를 모두 비움 (WithdrawPage)
 */
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { cleanup, render, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import type { PlanGuideResponse, TodayResponse } from '@/domain/plan/types'
import { createQueryClient } from '@/store'
import { OutboxSyncBridge } from './OutboxSyncBridge'
import { invalidatePlanState, planStateKeyOf } from './planStateSync'
import { queryKeys } from './queryKeys'
import { useAuthActions } from './useAuthActions'
import { resetTokenSessionForTest } from '@/services/auth/tokenSession'

const SUB = 'tester-sync'
const ranges = { mealDays: { min: 1, max: 14 }, containerCount: { min: 1, max: 28 } }
const guide = (inProgressPlanId: number | null) =>
  ({ guideRuleNo: 1, baseContainerCount: null, ranges, ruleVersion: 'r', inProgressPlanId }) as unknown as PlanGuideResponse
const today = (status: TodayResponse['status'], planId: number | null, extra: Partial<TodayResponse> = {}) =>
  ({
    status,
    planId,
    plan: planId === null ? null : { planId, status, mealDates: ['2026-12-15'], containers: [], myMenus: [] },
    lastPlanId: status === 'ENDED' ? planId : null,
    returnContainers: [],
    appNotices: [],
    ...extra,
  }) as unknown as TodayResponse

let client: QueryClient

beforeEach(() => {
  window.__runtime_config__ = {
    PREP_HOST: 'http://prep.test',
    RECIPE_HOST: 'http://recipe.test',
    AUTH_MODE: 'dev',
    DEV_USER_SUB: SUB,
    APP_VERSION: '0.1.0',
  }
  window.localStorage.clear()
  client = createQueryClient()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('null', { status: 404 })))
})

afterEach(() => {
  cleanup()
  delete window.__runtime_config__
  vi.unstubAllGlobals()
})

function Wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      <FeedbackProvider>
        <OutboxSyncBridge />
        {children}
      </FeedbackProvider>
    </QueryClientProvider>
  )
}

const guideStale = () => client.getQueryState(queryKeys.planGuide(SUB))?.isInvalidated ?? false
const seedSetupQueries = () => {
  client.setQueryData(queryKeys.planGuide(SUB), guide(5))
  client.setQueryData(queryKeys.calendar(SUB, '2026-12-14', '2027-01-10'), { days: [] })
}

describe('planStateKeyOf (판 상태 열쇠)', () => {
  it('상태 · 판 번호 · 지난 판 번호가 같으면 같은 열쇠, 하나라도 다르면 다름', () => {
    expect(planStateKeyOf(today('IN_PROGRESS', 5))).toBe(planStateKeyOf(today('IN_PROGRESS', 5)))
    expect(planStateKeyOf(today('IN_PROGRESS', 5))).not.toBe(planStateKeyOf(today('ENDED', 5)))
    expect(planStateKeyOf(today('ENDED', 5))).not.toBe(planStateKeyOf(today('NO_PLAN', null)))
    expect(planStateKeyOf(today('BEFORE_RECORD', 6))).not.toBe(planStateKeyOf(today('BEFORE_RECORD', 7)))
  })
})

describe('invalidatePlanState', () => {
  it('P03 안내 · 달력을 새로 받게 표시 (모든 사용자 몫), 오늘 값은 그대로', () => {
    seedSetupQueries()
    client.setQueryData(queryKeys.today(SUB), today('IN_PROGRESS', 5))
    invalidatePlanState(client)
    expect(guideStale()).toBe(true)
    expect(client.getQueryState(queryKeys.calendar(SUB, '2026-12-14', '2027-01-10'))?.isInvalidated).toBe(true)
    expect(client.getQueryState(queryKeys.today(SUB))?.isInvalidated).toBe(false)
  })
})

describe('OutboxSyncBridge: 오늘 값(P01)에서 판 상태가 바뀌면 P03 안내를 새로 받게 함', () => {
  it('진행 중 → ENDED (마지막 통까지 먹음 · 워커가 끝냄) → P03 무효', () => {
    render(<Wrapper>{null}</Wrapper>)
    client.setQueryData(queryKeys.today(SUB), today('IN_PROGRESS', 5))
    seedSetupQueries()
    expect(guideStale()).toBe(false)
    client.setQueryData(queryKeys.today(SUB), today('ENDED', 5))
    expect(guideStale()).toBe(true)
  })

  it('같은 판 상태로 다시 받으면(통 체크만 바뀜) 무효로 하지 않음', () => {
    render(<Wrapper>{null}</Wrapper>)
    client.setQueryData(queryKeys.today(SUB), today('IN_PROGRESS', 5))
    seedSetupQueries()
    client.setQueryData(queryKeys.today(SUB), today('IN_PROGRESS', 5, { appNotices: [] }))
    expect(guideStale()).toBe(false)
  })

  it('처음 받은 P01이 받아 둔 P03의 진행 중 판과 어긋나면(새로고침 없이 판이 끝남) P03 무효', () => {
    render(<Wrapper>{null}</Wrapper>)
    seedSetupQueries() // P03: 진행 중 판 5
    client.setQueryData(queryKeys.today(SUB), today('ENDED', 5))
    expect(guideStale()).toBe(true)
  })

  it('처음 받은 P01이 받아 둔 P03과 맞으면 그대로', () => {
    render(<Wrapper>{null}</Wrapper>)
    seedSetupQueries()
    client.setQueryData(queryKeys.today(SUB), today('IN_PROGRESS', 5))
    expect(guideStale()).toBe(false)
  })
})

describe('로그인이 바뀌면 판 짜기 쪽 조회를 새로 받게 함', () => {
  afterEach(() => resetTokenSessionForTest())

  it('체험판 시작(A03) 끝남 → P03 무효', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ accessToken: 'a.e30.c', tokenType: 'Bearer', expiresIn: 1800, account: { accountType: 'TRIAL', loginId: null, nickname: null } }),
            { status: 201, headers: { 'content-type': 'application/json' } },
          ),
      ),
    )
    seedSetupQueries()
    const { result } = renderHook(() => useAuthActions(), { wrapper: Wrapper })
    await result.current.startTrial()
    expect(guideStale()).toBe(true)
  })
})
