import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import type { TodayResponse } from '@/domain/plan/types'
import { OutboxSyncBridge } from '@/hooks/OutboxSyncBridge'
import { PATHS } from '@/router/screens'
import { closeDeviceDb } from '@/services/device/db'
import { getOutboxSnapshot, resetOutboxMirror } from '@/services/outbox/outboxStore'
import { resetOutboxSync } from '@/services/outbox/outboxSync'
import { createQueryClient } from '@/store'
import { addDays, todayKst } from '@/utils/kstDate'
import CatchUpPage from './CatchUpPage'
import TodayPage from './TodayPage'

const t = todayKst()

function plan(photoRequired: boolean, withReturn = true): TodayResponse {
  const containers = [
    { containerId: 1, mealDayOrder: 1, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
    { containerId: 2, mealDayOrder: 2, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
    { containerId: 3, mealDayOrder: 3, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
  ]
  return {
    status: 'IN_PROGRESS',
    planId: 7,
    returnContainers: withReturn ? containers.slice(0, 2).map(({ containerId, mealDayOrder, status, menu }) => ({ containerId, mealDayOrder, status, menu })) : [],
    appNotices: [],
    challengeId: photoRequired ? 31 : null,
    challengePhotoRequired: photoRequired,
    progress: { madeCount: 3, eatenCount: 0, remainingCount: 3 },
    todayContainer: { containerId: 1, mealDayOrder: 1, status: 'UNDECIDED', menu: null },
    plan: { planId: 7, status: 'IN_PROGRESS', mealDates: [addDays(t, -2), addDays(t, -1), t], myMenus: [], containers },
  } as unknown as TodayResponse
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let today: TodayResponse
let posts: Array<{ url: string; key: string | null; body: { changes: Array<{ containerId: number; newStatus: string }> } }>
let online: boolean
let bulkReply: (() => Response) | null

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  await closeDeviceDb()
  resetOutboxMirror()
  resetOutboxSync()
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.__runtime_config__ = { PREP_HOST: 'http://prep.test', RECIPE_HOST: 'http://recipe.test', AUTH_MODE: 'dev', DEV_USER_SUB: 'tester-c', APP_VERSION: '0.1.0' }
  posts = []
  online = true
  bulkReply = null
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/api/prep/today')) return json(200, today)
      if (url.endsWith('/api/prep/plan-guide')) return json(200, { ranges: { mealDays: { min: 1, max: 14 }, containerCount: { min: 1, max: 28 } } })
      if (url.includes('/bulk-status-changes')) {
        if (!online) throw new TypeError('Failed to fetch')
        const body = JSON.parse(String(init.body))
        posts.push({ url, key: new Headers(init.headers).get('Idempotency-Key'), body })
        if (bulkReply) return bulkReply()
        return json(200, {
          results: body.changes.map((c: { containerId: number }) => ({ containerId: c.containerId, result: 'APPLIED' })),
          progress: { madeCount: 3, eatenCount: 2, remainingCount: 1 },
          lunchboxDays: 3,
          alreadyApplied: false,
        })
      }
      return json(404, { code: 'PLAN_NOT_FOUND', message: '없음', details: [], context: null })
    }),
  )
})

afterEach(async () => {
  cleanup()
  resetOutboxSync()
  await new Promise((r) => setTimeout(r, 20))
  delete window.__runtime_config__
})

function renderApp(start: string = PATHS.today) {
  const router = createMemoryRouter(
    [
      { path: PATHS.today, element: <TodayPage /> },
      { path: PATHS.catchUp, element: <CatchUpPage /> },
    ],
    { initialEntries: [start] },
  )
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <FeedbackProvider>
        <OutboxSyncBridge />
        <RouterProvider router={router} />
      </FeedbackProvider>
    </QueryClientProvider>,
  )
}

describe('돌아옴 카드 (오늘, UFR-PREP-240)', () => {
  it('지난 통이 있으면 카드가 보이고 "나중에"를 누르면 닫히고 그날은 다시 안 보임', async () => {
    today = plan(false)
    const first = renderApp()
    expect(await screen.findByText('돌아왔네요. 지난 통 2개를 한 번에 정할까요?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '나중에' }))
    expect(screen.queryByText(/돌아왔네요/)).toBeNull()
    first.unmount()
    renderApp()
    expect(await screen.findByText(/오늘의 통/)).toBeTruthy()
    expect(screen.queryByText(/돌아왔네요/)).toBeNull()
  })

  it('지난 통이 없으면 카드가 없음', async () => {
    today = plan(false, false)
    renderApp()
    expect(await screen.findByText(/오늘의 통/)).toBeTruthy()
    expect(screen.queryByText(/돌아왔네요/)).toBeNull()
  })
})

describe('30 밀린 체크 한 번에 하기', () => {
  it('"모두 먹음" → 정했어요: 한 번에 보내고(P12, 멱등 키) 오늘로 돌아가 카드가 사라짐', async () => {
    today = plan(false)
    renderApp()
    fireEvent.click(await screen.findByRole('button', { name: '정하기' }))
    fireEvent.click(await screen.findByRole('button', { name: /모두 먹음/ }))
    fireEvent.click(screen.getByRole('button', { name: '2개 정했어요' }))
    expect(await screen.findByText(/오늘의 통/)).toBeTruthy()
    expect(screen.queryByText(/돌아왔네요/)).toBeNull()
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0].url).toContain('/api/prep/plans/7/containers/bulk-status-changes')
    expect(posts[0].key).toBeTruthy()
    expect(posts[0].body.changes.map((c) => [c.containerId, c.newStatus])).toEqual([
      [1, 'EATEN'],
      [2, 'EATEN'],
    ])
  })

  it('통마다 따로 고르고, 고른 것이 없으면 누를 수 없고, "나중에"는 보내지 않고 닫음', async () => {
    today = plan(false)
    renderApp(PATHS.catchUp)
    const done = await screen.findByRole('button', { name: '정했어요' })
    expect((done as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('radio', { name: '못 먹음' })[0])
    fireEvent.click(screen.getAllByRole('radio', { name: '상해서 버림' })[1])
    fireEvent.click(screen.getByRole('button', { name: '2개 정했어요' }))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0].body.changes.map((c) => c.newStatus)).toEqual(['NOT_EATEN', 'DISCARDED_SPOILED'])
  })

  it('"나중에"는 아무것도 보내지 않고 오늘로 돌아감 (빈칸 그대로)', async () => {
    today = plan(false)
    renderApp(PATHS.catchUp)
    fireEvent.click(await screen.findByRole('button', { name: '나중에' }))
    expect(await screen.findByText(/오늘의 통/)).toBeTruthy()
    expect(posts).toHaveLength(0)
    expect(screen.queryByText(/돌아왔네요/)).toBeNull()
  })

  it('챌린지 판: "먹음" 칸과 "모두 먹음"을 숨기고 사진 안내를 보임', async () => {
    today = plan(true)
    renderApp(PATHS.catchUp)
    expect(await screen.findByText(/먹은 통은 이번 판에서 사진과 함께 남겨요/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /모두 먹음/ })).toBeNull()
    expect(screen.queryByRole('radio', { name: '먹음' })).toBeNull()
    expect(screen.getAllByRole('radio', { name: '못 먹음' })).toHaveLength(2)
  })

  it('끊겨도 화면은 바로 바뀌고 보낼 목록에 남음 (연결되면 같은 키로 보냄)', async () => {
    today = plan(false)
    online = false
    renderApp()
    fireEvent.click(await screen.findByRole('button', { name: '정하기' }))
    fireEvent.click(await screen.findByRole('button', { name: /모두 먹음/ }))
    fireEvent.click(screen.getByRole('button', { name: '2개 정했어요' }))
    expect(await screen.findByText(/오늘의 통/)).toBeTruthy()
    expect(screen.queryByText(/돌아왔네요/)).toBeNull()
    await waitFor(() => expect(getOutboxSnapshot().filter((x) => x.kind === 'bulkStatusChange')).toHaveLength(1))
    expect(posts).toHaveLength(0)
  })

  it('서버가 409 PHOTO_REQUIRED로 거절하면 탓하지 않는 사진 안내를 보임', async () => {
    today = plan(false)
    bulkReply = () => json(409, { code: 'PHOTO_REQUIRED', message: '서버 문구', details: [], context: { containerIds: [1] } })
    renderApp(PATHS.today)
    fireEvent.click(await screen.findByRole('button', { name: '정하기' }))
    fireEvent.click(await screen.findByRole('button', { name: /모두 먹음/ }))
    fireEvent.click(screen.getByRole('button', { name: '2개 정했어요' }))
    expect((await screen.findAllByText(/먹은 통은 이번 판에서 사진과 함께 남겨요/)).length).toBeGreaterThan(0)
  })
})
