import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configure } from '@testing-library/react'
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
import ReviewBlanksPage from './ReviewBlanksPage'

// 병렬 실행으로 느려져도 흔들리지 않게 기다림 값을 넉넉히 (기본 1초)
configure({ asyncUtilTimeout: 5000 })

const t = todayKst()

function endedPlan(photoRequired: boolean): TodayResponse {
  return {
    status: 'ENDED',
    planId: 7,
    returnContainers: [],
    appNotices: [],
    challengeId: photoRequired ? 31 : null,
    challengePhotoRequired: photoRequired,
    progress: { madeCount: 3, eatenCount: 1, remainingCount: 2 },
    todayContainer: null,
    plan: {
      planId: 7,
      status: 'ENDED',
      mealDates: [addDays(t, -4), addDays(t, -1)],
      myMenus: [],
      containers: [
        { containerId: 1, mealDayOrder: 1, status: 'EATEN', checkedDate: addDays(t, -4), challengePhotoId: null, menu: null },
        { containerId: 2, mealDayOrder: 2, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
        { containerId: 3, mealDayOrder: 3, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
      ],
    },
  } as TodayResponse
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let today: TodayResponse
let sent: Array<{ url: string; body: unknown }>

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  await closeDeviceDb()
  resetOutboxMirror()
  resetOutboxSync()
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.__runtime_config__ = { PREP_HOST: 'http://prep.test', RECIPE_HOST: 'http://recipe.test', AUTH_MODE: 'dev', DEV_USER_SUB: 'tester-b', APP_VERSION: '0.1.0' }
  sent = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/api/prep/today')) return json(200, today)
      if (url.includes('/blank-fills')) {
        sent.push({ url, body: JSON.parse(String(init.body)) })
        return json(200, { progress: { madeCount: 3, eatenCount: 1, remainingCount: 0 }, allEaten: false, alreadyApplied: false })
      }
      return json(404, { code: 'PLAN_NOT_FOUND', message: '없음', details: [], context: null })
    }),
  )
})

afterEach(() => {
  cleanup()
  delete window.__runtime_config__
})

function renderBlanks() {
  const router = createMemoryRouter(
    [
      { path: '/review/blanks', element: <ReviewBlanksPage /> },
      { path: '/review/reasons', element: <p>까닭 화면</p> },
    ],
    { initialEntries: ['/review/blanks'] },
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

describe('15 빈칸 메우기 - 챌린지 판', () => {
  it('사진 없는 빈칸은 "먹음" 칸과 "모두 먹음"을 숨기고 못 먹음 · 상해서 버림만 보임', async () => {
    today = endedPlan(true)
    renderBlanks()
    expect(await screen.findByText(/체크 안 된 통이 2개 있어요/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /모두 먹음/ })).toBeNull()
    expect(screen.queryByRole('radio', { name: '먹음' })).toBeNull()
    expect(screen.getAllByRole('radio', { name: '못 먹음' })).toHaveLength(2)
    expect(screen.getAllByRole('radio', { name: '상해서 버림' })).toHaveLength(2)
    expect(screen.getByText(/먹음에 사진이 필요해서/)).toBeTruthy()
  })

  it('챌린지 밖 판은 지금처럼 세 칸과 "모두 먹음"', async () => {
    today = endedPlan(false)
    renderBlanks()
    expect(await screen.findByRole('button', { name: /모두 먹음/ })).toBeTruthy()
    expect(screen.getAllByRole('radio', { name: '먹음' })).toHaveLength(2)
  })

  it('챌린지 판에서 못 먹음을 고르고 다음으로 가면 먹음 없이 보냄', async () => {
    today = endedPlan(true)
    renderBlanks()
    const miss = await screen.findAllByRole('radio', { name: '못 먹음' })
    fireEvent.click(miss[0])
    fireEvent.click(screen.getByRole('button', { name: '다음' }))
    expect(await screen.findByText('까닭 화면')).toBeTruthy()
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].body).toEqual({ fills: [{ containerId: 2, newStatus: 'NOT_EATEN' }] })
  })
})
