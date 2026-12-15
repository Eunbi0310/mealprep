import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import type { TodayResponse } from '@/domain/plan/types'
import { OutboxSyncBridge } from '@/hooks/OutboxSyncBridge'
import { closeDeviceDb } from '@/services/device/db'
import { resetOutboxMirror } from '@/services/outbox/outboxStore'
import { resetOutboxSync } from '@/services/outbox/outboxSync'
import { createQueryClient } from '@/store'
import { addDays, todayKst } from '@/utils/kstDate'
import TodayPage from './TodayPage'

const t = todayKst()
const myMenu = { kind: 'MY_MENU' as const, recipeId: null, recipeVersion: null, name: '엄마표 제육', myMenuId: 77 }

/** 시험 값: 5통 중 2통 먹음, 오늘의 통 3번 (Prism inProgress 예시와 같은 모양, 날짜만 오늘 기준) */
function inProgress(): TodayResponse {
  return {
    status: 'IN_PROGRESS',
    planId: 7,
    returnContainers: [],
    appNotices: [],
    progress: { madeCount: 5, eatenCount: 2, remainingCount: 3 },
    todayContainer: { containerId: 3, mealDayOrder: 2, status: 'UNDECIDED', menu: myMenu },
    plan: {
      planId: 7,
      status: 'IN_PROGRESS',
      mealDates: [addDays(t, -2), addDays(t, -1), t, addDays(t, 1)],
      myMenus: [],
      containers: [
        { containerId: 1, mealDayOrder: 1, status: 'EATEN', checkedDate: addDays(t, -2), challengePhotoId: null, menu: myMenu },
        { containerId: 2, mealDayOrder: 2, status: 'EATEN', checkedDate: addDays(t, -1), challengePhotoId: null, menu: null },
        { containerId: 3, mealDayOrder: 3, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: myMenu },
        { containerId: 4, mealDayOrder: 4, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
        { containerId: 5, mealDayOrder: 4, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
      ],
    },
  } as TodayResponse
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let posts: Array<{ url: string; key: string | null; body: Record<string, unknown> }>
let today: TodayResponse

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  await closeDeviceDb()
  resetOutboxMirror()
  resetOutboxSync()
  window.__runtime_config__ = {
    PREP_HOST: 'http://prep.test',
    RECIPE_HOST: 'http://recipe.test',
    AUTH_MODE: 'dev',
    DEV_USER_SUB: 'tester-a',
    APP_VERSION: '0.1.0',
  }
  posts = []
  today = inProgress()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/api/prep/today')) return json(200, today)
      if (url.endsWith('/api/prep/plan-guide')) return json(200, { ranges: { mealDays: { min: 1, max: 14 }, containerCount: { min: 1, max: 28 } } })
      if (url.includes('/status-changes')) {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>
        posts.push({ url, key: new Headers(init.headers).get('Idempotency-Key'), body })
        const id = Number(/containers\/(\d+)\//.exec(url)?.[1])
        return json(200, {
          container: { containerId: id, mealDayOrder: 1, status: body.newStatus },
          progress: { madeCount: 5, eatenCount: 3, remainingCount: 2 },
          lateCheck: false,
          alreadyApplied: false,
        })
      }
      return json(404, { code: 'PLAN_NOT_FOUND', message: '없음', details: [], context: null })
    }),
  )
})

afterEach(() => {
  cleanup()
  delete window.__runtime_config__
  delete window.dataLayer
})

/** 행동 이벤트 켜기 · 넣은 이벤트 보기 */
const analyticsOn = () => {
  window.__runtime_config__ = { ...window.__runtime_config__, GTM_ID: 'GTM-TEST1' }
  window.dataLayer = []
}
const sent = () => (window.dataLayer ?? []).filter((x) => (x as { event?: string }).event)

function renderToday() {
  const router = createMemoryRouter([{ path: '/today', element: <TodayPage /> }], { initialEntries: ['/today'] })
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <FeedbackProvider>
        <OutboxSyncBridge />
        <RouterProvider router={router} />
      </FeedbackProvider>
    </QueryClientProvider>,
  )
}

describe('10 오늘', () => {
  it('상태 A: 오늘의 통(가장 작은 번호의 안 정함)과 다음 통을 보여 줌', async () => {
    renderToday()
    expect(await screen.findByText('오늘의 통 · 3번째 통')).toBeTruthy()
    expect(screen.getByText('다음 통 · 4번째 통')).toBeTruthy()
    expect(screen.getByRole('button', { name: '3번째 통, 엄마표 제육, 먹음으로 남기기' })).toBeTruthy()
  })

  it('먹음: 누르기 1번으로 화면이 바로 바뀌고, 멱등 키·+09:00 시각으로 보냄. 되돌리기는 고침으로 보냄', async () => {
    renderToday()
    fireEvent.click(await screen.findByRole('button', { name: /먹음으로 남기기/ }))
    expect(await screen.findByText('오늘의 통 · 4번째 통')).toBeTruthy()
    expect(screen.getByText('3번째 통을 먹음으로 남겼어요')).toBeTruthy()
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0].url).toBe('http://prep.test/api/prep/plans/7/containers/3/status-changes')
    expect(posts[0].key).toMatch(/^[A-Za-z0-9-]{8,64}$/)
    expect(posts[0].body).toMatchObject({ newStatus: 'EATEN', method: 'AT_THE_TIME', swapped: false })
    expect(String(posts[0].body.pressedAt)).toMatch(/\+09:00$/)

    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }))
    expect(await screen.findByText('오늘의 통 · 3번째 통')).toBeTruthy()
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1].body).toMatchObject({ newStatus: 'UNDECIDED', method: 'CORRECTION' })
    expect(posts[1].key).not.toBe(posts[0].key)
  })

  it('이벤트: 먹음은 meal_check 한 번, 되돌리기는 meal_check_undo로만. 메뉴 이름은 없음', async () => {
    analyticsOn()
    renderToday()
    fireEvent.click(await screen.findByRole('button', { name: /먹음으로 남기기/ }))
    await waitFor(() => expect(sent()).toHaveLength(1))
    expect(sent()[0]).toEqual({
      event: 'meal_check',
      event_params: { status: 'eaten', check_method: 'at_the_time', with_photo: 'no', place: 'today', seconds_to_check: expect.any(Number), site: 'app' },
    })
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }))
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(sent().slice(1)).toEqual([{ event: 'meal_check_undo', event_params: { place: 'today', site: 'app' } }])
    expect(JSON.stringify(window.dataLayer)).not.toContain('제육')
  })

  it('빠르게 두 번 누르면 한 번만 남김', async () => {
    renderToday()
    const eat = await screen.findByRole('button', { name: /먹음으로 남기기/ })
    act(() => {
      fireEvent.click(eat)
      fireEvent.click(eat)
    })
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(screen.getByText('오늘의 통 · 4번째 통')).toBeTruthy()
  })

  it('상태 G: 판이 끝나면 먹음 버튼 대신 판 돌아보기 (다 먹지 않은 판은 "마쳤어요")', async () => {
    const ended = inProgress()
    ended.status = 'ENDED'
    ended.todayContainer = null
    ended.plan = { ...ended.plan!, status: 'ENDED', mealDates: [addDays(t, -4), addDays(t, -1)] }
    today = ended
    renderToday()
    expect(await screen.findByText('이번 판을 마쳤어요')).toBeTruthy()
    expect(screen.getByRole('button', { name: '판 돌아보기' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /먹음으로 남기기/ })).toBeNull()
    expect(screen.getByText(/체크 안 된 통 3개는 돌아보기에서 정해요/)).toBeTruthy()
    // 요약 카드도 아래 카드와 같은 말 (제품 검증 1차 M3): 기간이 지난 통을 "남은 통"이라 하지 않음
    expect(screen.getByText('먹음 2 · 못 먹음 0 · 체크 안 된 통 3개')).toBeTruthy()
    expect(screen.queryByText(/남은 통 \d+개/)).toBeNull()
  })

  it('상태 B: 판은 시작했지만 통을 아직 안 적음 → 먹음 버튼 대신 만든 통 수 적기 입구', async () => {
    const before = inProgress()
    before.status = 'BEFORE_RECORD'
    before.todayContainer = null
    before.plan = { ...before.plan!, status: 'BEFORE_RECORD', containers: [] }
    today = before
    renderToday()
    expect(await screen.findByText('요리 다 했나요?')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /먹음으로 남기기/ })).toBeNull()
  })

  it('상태 E: 서버가 409 ALL_CONTAINERS_CHECKED로 체크를 거절하면 알림 띠 대신 12 아래 창을 바로 띄움', async () => {
    const fetchMock = vi.mocked(fetch)
    const base = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).includes('/status-changes'))
        return json(409, { code: 'ALL_CONTAINERS_CHECKED', message: '모든 통을 이미 체크했어요', details: [], context: { progress: { madeCount: 5, eatenCount: 5, remainingCount: 0 } } })
      return base(input, init)
    })
    renderToday()
    fireEvent.click(await screen.findByRole('button', { name: /먹음으로 남기기/ }))
    expect(await screen.findByText('더 만들었어요')).toBeTruthy()
    expect(screen.getByText(/통을 더 만들었나요\?/)).toBeTruthy()
    expect(screen.queryByText('모든 통을 이미 체크했어요')).toBeNull()
  })

  it('먹음 뒤 "방금 먹은 통" 줄에 사진 남기기(선택) 단추. 먹음은 사진 없이 끝남', async () => {
    renderToday()
    fireEvent.click(await screen.findByRole('button', { name: /먹음으로 남기기/ }))
    expect(await screen.findByRole('button', { name: '3번째 통 사진 남기기, 선택' })).toBeTruthy()
    expect(screen.getByText('사진은 안 남겨도 돼요')).toBeTruthy()
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(JSON.stringify(posts[0].body)).not.toMatch(/photo/i)
  })

  it('상태 C: 판 없음 → 다음 판 날짜 + 새 판 시작', async () => {
    today = { status: 'NO_PLAN', returnContainers: [], appNotices: [{ kind: 'NEXT_PLAN_DAY_BEFORE', noticeDate: t }], nextPlanDate: addDays(t, 1) } as TodayResponse
    renderToday()
    expect(await screen.findByRole('button', { name: '새 판 시작' })).toBeTruthy()
    expect(screen.getByText('내일 새 판을 시작해 볼까요?')).toBeTruthy()
  })
})
