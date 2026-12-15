import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { cleanup, render, renderHook, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import type { TodayResponse } from '@/domain/plan/types'
import { ApiError, normalizeHttpError } from '@/services/api/errors'
import { createQueryClient } from '@/store'
import { OutboxSyncBridge } from './OutboxSyncBridge'
import { queryKeys } from './queryKeys'
import { accountKindOf, isNewMemberError, useAccountKind, useAddMyMenu } from './usePlanCreation'

const MEMBER_NOT_FOUND = {
  code: 'MEMBER_NOT_FOUND',
  message: '회원 정보를 찾을 수 없어요. 다시 로그인해 주세요',
  details: [],
  context: null,
}
const networkError = () =>
  new ApiError({ status: 0, code: 'NETWORK_ERROR', message: '', details: [], context: null, retryAfterSeconds: null })

describe('isNewMemberError (회원 줄 없음)', () => {
  it('401 MEMBER_NOT_FOUND는 회원이 아직 없음', () => {
    expect(isNewMemberError(normalizeHttpError(401, MEMBER_NOT_FOUND))).toBe(true)
  })
  it('진입점 401 {"message":"Unauthorized"}는 회원 없음이 아님 (불러오기 실패 · 다시 로그인)', () => {
    expect(isNewMemberError(normalizeHttpError(401, { message: 'Unauthorized' }))).toBe(false)
  })
  it('5xx · 끊김은 회원 없음이 아님 (규칙 4)', () => {
    expect(isNewMemberError(normalizeHttpError(500, null))).toBe(false)
    expect(isNewMemberError(networkError())).toBe(false)
    expect(isNewMemberError(new Error('x'))).toBe(false)
  })
})

describe('accountKindOf (다시 로그인 뒤 갈 곳, uiux 4-4)', () => {
  const noPlan = { status: 'NO_PLAN', returnContainers: [], appNotices: [] } as unknown as TodayResponse
  it('P01 401 MEMBER_NOT_FOUND (회원 줄 없는 새 sub) → new (02)', () => {
    expect(accountKindOf(null, normalizeHttpError(401, MEMBER_NOT_FOUND))).toBe('new')
  })
  it('그 밖 오류(진입점 401 · 5xx · 끊김 · 알 수 없음) → member (10, 지금 동작)', () => {
    expect(accountKindOf(null, normalizeHttpError(401, { message: 'Unauthorized' }))).toBe('member')
    expect(accountKindOf(null, normalizeHttpError(500, null))).toBe('member')
    expect(accountKindOf(null, networkError())).toBe('member')
    expect(accountKindOf(null, new Error('x'))).toBe('member')
  })
  it('P01 200: 판 없음 + 지난 판 없음 + 예정일 없음 → new, 하나라도 있으면 member', () => {
    expect(accountKindOf(noPlan, null)).toBe('new')
    expect(accountKindOf({ ...noPlan, lastPlanId: 3 } as TodayResponse, null)).toBe('member')
    expect(accountKindOf({ ...noPlan, nextPlanDate: '2026-12-20' } as TodayResponse, null)).toBe('member')
    expect(accountKindOf({ ...noPlan, status: 'IN_PROGRESS' } as TodayResponse, null)).toBe('member')
  })
})

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let todayReply: () => Response
let client: QueryClient

beforeEach(() => {
  window.__runtime_config__ = {
    PREP_HOST: 'http://prep.test',
    RECIPE_HOST: 'http://recipe.test',
    AUTH_MODE: 'dev',
    DEV_USER_SUB: 'tester-new',
    APP_VERSION: '0.1.0',
  }
  client = createQueryClient()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => (url.endsWith('/api/prep/today') ? todayReply() : json(404, null))),
  )
})

afterEach(() => {
  cleanup()
  delete window.__runtime_config__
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

describe('useAccountKind (실제 P01 응답으로)', () => {
  it('새 sub: P01 401 MEMBER_NOT_FOUND → new, "다시 로그인해 주세요" 알림 띠 없음', async () => {
    todayReply = () => json(401, MEMBER_NOT_FOUND)
    const { result } = renderHook(() => useAccountKind(), { wrapper: Wrapper })
    expect(await result.current()).toBe('new')
    expect(screen.queryByText(MEMBER_NOT_FOUND.message)).toBeNull()
  })
  it('진입점 401 · 500 → member (지금처럼 10)', async () => {
    const { result } = renderHook(() => useAccountKind(), { wrapper: Wrapper })
    todayReply = () => json(401, { message: 'Unauthorized' })
    expect(await result.current()).toBe('member')
    todayReply = () => json(500, { code: 'INTERNAL_ERROR', message: '잠시 뒤', details: [], context: null })
    expect(await result.current()).toBe('member')
  })
  it('지난 판이 있는 회원 → member, 받은 값은 오늘 캐시에 넣음 (10이 다시 부르지 않음)', async () => {
    const t = { status: 'NO_PLAN', returnContainers: [], appNotices: [], lastPlanId: 9 }
    todayReply = () => json(200, t)
    const { result } = renderHook(() => useAccountKind(), { wrapper: Wrapper })
    expect(await result.current()).toBe('member')
    expect(client.getQueryData(queryKeys.today('tester-new'))).toMatchObject({ lastPlanId: 9 })
  })
})

describe('OutboxSyncBridge 401 알림: 판 짜기 쪽 조회의 회원 없음은 뺌', () => {
  const reject = (key: readonly unknown[]) =>
    client
      .fetchQuery({ queryKey: key, retry: false, queryFn: () => Promise.reject(normalizeHttpError(401, MEMBER_NOT_FOUND)) })
      .catch(() => null)

  it('P04 달력 · P03 안내 MEMBER_NOT_FOUND (02의 새 계정) → 알림 없음', async () => {
    render(<Wrapper>{null}</Wrapper>)
    await reject(queryKeys.calendar('tester-new', '2026-12-14', '2027-01-10'))
    await reject(queryKeys.planGuide('tester-new'))
    expect(screen.queryByText(MEMBER_NOT_FOUND.message)).toBeNull()
  })
  it('P01 오늘 MEMBER_NOT_FOUND (탈퇴 뒤 남은 토큰) → 서버 문구로 알림 (지금처럼)', async () => {
    render(<Wrapper>{null}</Wrapper>)
    await reject(queryKeys.today('tester-new'))
    expect(await screen.findByText(MEMBER_NOT_FOUND.message)).toBeTruthy()
  })
})

describe('useAddMyMenu 멱등 키 비교에 그림 열쇠도 (GA-3)', () => {
  it('같은 이름 · 같은 그림으로 다시 보내면 같은 키, 그림이 다르면 새 키', async () => {
    const keys: string[] = []
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        keys.push(new Headers(init?.headers).get('Idempotency-Key') ?? '')
        bodies.push(JSON.parse(String(init?.body)))
        return json(500, { code: 'INTERNAL', message: 'x', details: [], context: null })
      }),
    )
    const { result } = renderHook(() => useAddMyMenu(9), { wrapper: Wrapper })
    const send = async (input: { name: string; imageKey?: string | null }) => {
      await result.current.mutateAsync(input).catch(() => undefined)
    }
    await send({ name: '카레', imageKey: 'f-curry' })
    await send({ name: '카레', imageKey: 'f-curry' })
    await send({ name: '카레', imageKey: 'f-bap' })
    await send({ name: '카레' })
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
    expect(keys[3]).not.toBe(keys[2])
    expect(bodies[3]).toEqual({ name: '카레' })
    expect(bodies[0]).toEqual({ name: '카레', imageKey: 'f-curry' })
  })
})
