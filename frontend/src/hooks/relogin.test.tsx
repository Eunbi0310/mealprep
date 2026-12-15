import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import StartPage from '@/pages/start/StartPage'
import { PATHS } from '@/router/screens'
import { ApiError } from '@/services/api/errors'
import { hasLoginSession } from '@/services/auth/login'
import { resetTokenSessionForTest, setSessionFromResponse } from '@/services/auth/tokenSession'
import { closeDeviceDb, deviceDb } from '@/services/device/db'
import { addOutboxItem, resetOutboxMirror } from '@/services/outbox/outboxStore'
import { resetOutboxSync } from '@/services/outbox/outboxSync'
import { createQueryClient } from '@/store'
import { OutboxSyncBridge } from './OutboxSyncBridge'
import { ReloginNavigator } from './useRelogin'

/**
 * 로그인이 풀렸을 때 막다른 길 없애기 (제품 검증 1차 M6, TC-026 · TC-006)
 * - 화면 조회가 401 → 알림 띠 "다시 로그인해 주세요" + "다시 로그인" 단추
 * - 누르면 이 기기 로그인을 지우고 01로 (v1.1: 회원가입 · 로그인 · 체험판 단추). 보낼 목록에 남은 체크는 그대로
 */
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  await closeDeviceDb()
  resetOutboxMirror()
  resetOutboxSync()
  localStorage.clear()
  window.__runtime_config__ = {
    PREP_HOST: 'http://prep.test',
    RECIPE_HOST: 'http://recipe.test',
    AUTH_MODE: 'dev',
    DEV_USER_SUB: 'tester-a',
    APP_VERSION: '0.1.0',
  }
  // 보낼 목록 · 화면 조회 모두 401 (로그인 풀림 흉내)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } })),
  )
})

afterEach(() => {
  cleanup()
  resetTokenSessionForTest()
  delete window.__runtime_config__
  vi.unstubAllGlobals()
})

/** 10 자리: 조회 하나가 401 */
function TodayProbe() {
  useQuery({
    queryKey: ['today', 'tester-a'],
    retry: false,
    queryFn: () => {
      throw new ApiError({ status: 401, code: 'UNAUTHORIZED', message: '다시 로그인해 주세요', details: [], context: null, retryAfterSeconds: null })
    },
  })
  return <p>10 화면</p>
}

function renderApp() {
  const router = createMemoryRouter(
    [
      {
        // 앱 레이아웃(TabLayout · StepLayout)처럼 ReloginNavigator를 둠
        element: (
          <>
            <ReloginNavigator />
            <Outlet />
          </>
        ),
        children: [
          { path: PATHS.today, element: <TodayProbe /> },
          { path: PATHS.start, element: <StartPage /> },
        ],
      },
    ],
    { initialEntries: [PATHS.today] },
  )
  render(
    <QueryClientProvider client={createQueryClient()}>
      <FeedbackProvider>
        <OutboxSyncBridge />
        <RouterProvider router={router} />
      </FeedbackProvider>
    </QueryClientProvider>,
  )
  return router
}

describe('로그인 풀림 → 다시 로그인 (M6)', () => {
  it('조회 401: 알림 띠에 "다시 로그인" 단추 → 01 다시 로그인 창, 못 보낸 체크는 남고 01 위쪽에 개수', async () => {
    setSessionFromResponse({ accessToken: 'e30.e30.sig', tokenType: 'Bearer', expiresIn: 1800, account: { accountType: 'TRIAL', loginId: null, nickname: null } })
    await addOutboxItem('tester-a', {
      kind: 'statusChange',
      planId: 7,
      containerId: 2,
      body: { newStatus: 'EATEN', method: 'AT_THE_TIME', pressedAt: '2026-12-14T12:00:00+09:00' },
    } as never)
    const router = renderApp()
    expect(await screen.findByText('다시 로그인해 주세요')).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: '다시 로그인' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.start))
    // 01이 10으로 튕기지 않고 세 단추(회원가입 · 로그인 · 체험판으로 진행)를 보임
    expect(await screen.findByRole('link', { name: '회원가입' })).toBeTruthy()
    expect(screen.getByRole('link', { name: '로그인' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '체험판으로 진행' })).toBeTruthy()
    expect(hasLoginSession()).toBe(false)
    // 보낼 목록은 지우지 않음
    const db = await deviceDb()
    expect(await db?.count('outbox')).toBe(1)
    expect(await screen.findByText('로그인하면 보내지 못한 체크 1개를 이어서 보내요')).toBeTruthy()
  })
})
