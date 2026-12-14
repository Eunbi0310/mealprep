import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { onlineManager, QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import { MyMenuSheet } from '@/components/plan/MyMenuSheet'
import { queryKeys } from '@/hooks/queryKeys'
import { PATHS } from '@/router/screens'
import { closeDeviceDb } from '@/services/device/db'
import { loadPlanDraft, loadStartedPlan, savePlanDraft } from '@/services/device/planDraft'
import { createQueryClient } from '@/store'
import { addDays, todayKst } from '@/utils/kstDate'
import PlanCountPage from './PlanCountPage'
import PlanDaysPage from './PlanDaysPage'

const t = todayKst()
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let calls: Array<{ method: string; url: string; key: string | null; body: Record<string, unknown> | null }>
let startStatus: number
let myMenuStatus: number
/** P03이 돌려줄 진행 중 판 번호 (판 시작에 성공하면 그 판 번호로 바뀜 = 실제 서버와 같음) */
let guideInProgress: number | null

beforeAll(() => {
  // jsdom에는 dialog.showModal이 없음 → open 속성만 붙임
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
  window.localStorage.clear()
  window.__runtime_config__ = {
    PREP_HOST: 'http://prep.test',
    RECIPE_HOST: 'http://recipe.test',
    AUTH_MODE: 'dev',
    DEV_USER_SUB: 'tester-a',
    APP_VERSION: '0.1.0',
    PRIVACY_POLICY_VERSION: '2026-12-01',
  }
  calls = []
  startStatus = 201
  myMenuStatus = 200
  guideInProgress = null
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null
      calls.push({ method, url, key: new Headers(init.headers).get('Idempotency-Key'), body })
      if (url.endsWith('/api/prep/plan-guide')) {
        return json(200, {
          guideRuleNo: 1,
          baseContainerCount: null,
          ranges: { mealDays: { min: 1, max: 14 }, containerCount: { min: 1, max: 28 } },
          inProgressPlanId: guideInProgress,
        })
      }
      if (url.endsWith('/api/prep/plans') && method === 'POST') {
        if (startStatus >= 500) return json(startStatus, { code: 'INTERNAL', message: '잠시 뒤', details: [], context: null })
        if (startStatus === 401) return json(401, { message: 'Unauthorized' })
        guideInProgress = 1043
        return json(startStatus, { planId: 1043, status: 'BEFORE_RECORD', mealDates: body?.mealDates })
      }
      if (url.endsWith('/my-menus')) {
        if (myMenuStatus >= 500) return json(myMenuStatus, { code: 'INTERNAL', message: '잠시 뒤', details: [], context: null })
        return json(200, { myMenuId: 91, name: body?.name })
      }
      if (url.endsWith('/api/prep/today')) return json(200, { status: 'NO_PLAN', planId: null, plan: null, returnContainers: [], appNotices: [] })
      return json(404, { code: 'NOT_FOUND', message: '없음', details: [], context: null })
    }),
  )
})

afterEach(() => {
  cleanup()
  onlineManager.setOnline(true)
  delete window.__runtime_config__
  vi.unstubAllGlobals()
})

function renderAt(path: string, client: QueryClient = createQueryClient()) {
  const router = createMemoryRouter(
    [
      { path: PATHS.planDays, element: <PlanDaysPage /> },
      { path: PATHS.planCount, element: <PlanCountPage /> },
      { path: PATHS.containers, element: <p>08 화면</p> },
      { path: PATHS.today, element: <p>10 화면</p> },
      { path: PATHS.start, element: <StartProbe /> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={client}>
      <FeedbackProvider>
        <RouterProvider router={router} />
      </FeedbackProvider>
    </QueryClientProvider>,
  )
  return router
}

/** 01 자리: 다시 로그인 창을 열라는 표시(state.relogin)를 보임 */
function StartProbe() {
  const state = useLocation().state as { relogin?: boolean } | null
  return <p>01 화면{state?.relogin ? ' · 다시 로그인' : ''}</p>
}

const prepCalls = () => calls.filter((c) => c.url.includes('/api/prep/'))

describe('02 먹을 날 고르기 (가입 전)', () => {
  it('기본 내일부터 7일, 0일이면 다음을 눌러도 넘어가지 않고 문구', async () => {
    const router = renderAt(PATHS.planDays)
    expect(await screen.findByText(/고른 날 7일/)).toBeTruthy()
    const picked = screen.getAllByRole('button', { pressed: true })
    expect(picked).toHaveLength(7)
    for (const b of picked) fireEvent.click(b)
    expect(screen.getByText('고른 날 0일')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '다음: 통 수 정하기' }))
    expect(screen.getAllByText('먹을 날을 하루 이상 골라 주세요').length).toBeGreaterThan(0)
    expect(router.state.location.pathname).toBe(PATHS.planDays)
    expect(prepCalls()).toHaveLength(0)
  })

  it('15일째는 고르지 않고 "먹을 날은 최대 14일이에요"', async () => {
    renderAt(PATHS.planDays)
    await screen.findByText(/고른 날 7일/)
    const free = () => screen.getAllByRole('button', { pressed: false })
    for (let i = 0; i < 7; i += 1) fireEvent.click(free()[0])
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(14)
    fireEvent.click(free()[0])
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(14)
    expect(screen.getAllByText('먹을 날은 최대 14일이에요').length).toBeGreaterThan(0)
  })

  it('다음: 고른 날을 기기에 두고 03으로 (서버 호출 0건)', async () => {
    const router = renderAt(PATHS.planDays)
    await screen.findByText(/고른 날 7일/)
    fireEvent.click(screen.getByRole('button', { name: '다음: 통 수 정하기' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.planCount))
    expect(loadPlanDraft()?.mealDates).toHaveLength(7)
    expect(prepCalls()).toHaveLength(0)
  })
})

describe('03 통 수 → 04 가입 안내 → 판 시작', () => {
  const draftDays = [addDays(t, 1), addDays(t, 2), addDays(t, 3), addDays(t, 4), addDays(t, 5)]

  it('가입 전 판 시작은 가입 안내. 만 14세 확인 전 버튼은 막힘, 로그인하면 동의 값과 함께 P06 → 08', async () => {
    savePlanDraft({ mealDates: draftDays, containerCount: null })
    const router = renderAt(PATHS.planCount)
    expect(await screen.findByText('첫 판이라 고른 날 수만큼 안내해요.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '판 시작' }))
    expect(await screen.findByText('고른 먹을 날 5일 · 5통은 그대로 이어져요.')).toBeTruthy()

    const kakao = screen.getByRole('button', { name: '카카오 로그인' })
    expect(kakao.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(kakao)
    expect(prepCalls()).toHaveLength(0)

    fireEvent.click(screen.getByRole('checkbox', { name: '만 14세 이상이에요 (필수)' }))
    fireEvent.click(kakao)
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/api/prep/plans'))).toBe(true))
    const start = calls.find((c) => c.url.endsWith('/api/prep/plans'))
    expect(start?.key).toMatch(/^[A-Za-z0-9-]{8,64}$/)
    expect(start?.body).toMatchObject({
      mealDates: draftDays,
      confirmedContainerCount: 5,
      suggestedContainerCount: 5,
      guideRuleNo: 1,
      consent: { over14Confirmed: true, privacyPolicyVersion: '2026-12-01' },
    })
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.containers), { timeout: 3000 })
    expect(loadStartedPlan('tester-a')?.planId).toBe(1043)
    expect(loadPlanDraft()).toBeNull()
  })

  it('만 14세 미만: 창 내용이 바뀌고 닫기만', async () => {
    savePlanDraft({ mealDates: draftDays, containerCount: 3 })
    renderAt(PATHS.planCount)
    fireEvent.click(await screen.findByRole('button', { name: '판 시작' }))
    fireEvent.click(await screen.findByRole('button', { name: '만 14세 미만이에요' }))
    expect(await screen.findByText('만 14세 미만은 가입하고 이용할 수 없어요')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '카카오 로그인' })).toBeNull()
    expect(screen.getByRole('button', { name: '닫기' })).toBeTruthy()
  })

  it('판 시작 5xx: 문구, 다시 누르면 같은 멱등 키', async () => {
    window.localStorage.setItem('mealprep.devLogin', 'tester-a')
    savePlanDraft({ mealDates: draftDays, containerCount: 4 })
    startStatus = 503
    renderAt(PATHS.planCount)
    await screen.findByText('첫 판이라 고른 날 수만큼 안내해요.')
    fireEvent.click(screen.getByRole('button', { name: '판 시작' }))
    expect(await screen.findByText('판을 시작하지 못했어요. 다시 눌러 주세요')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '판 시작' }))
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith('/api/prep/plans'))).toHaveLength(2))
    const [a, b] = calls.filter((c) => c.url.endsWith('/api/prep/plans'))
    expect(a.key).toBe(b.key)
    expect(a.body?.confirmedContainerCount).toBe(4)
    expect(a.body?.consent).toBeNull()
  })
})

describe('03 끊긴 채 판 시작 · 로그인 풀림 (제품 검증 1차 M1 · M6)', () => {
  const draftDays = [addDays(t, 1), addDays(t, 2)]

  it('끊긴 채 판 시작: "•••"만 보이지 않고 회색 안내 한 줄, 다시 연결되면 저절로 저장 · 08 (판 1개)', async () => {
    window.localStorage.setItem('mealprep.devLogin', 'tester-a')
    savePlanDraft({ mealDates: draftDays, containerCount: 2 })
    const router = renderAt(PATHS.planCount)
    await screen.findByText('첫 판이라 고른 날 수만큼 안내해요.')
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith('/plan-guide')).length).toBeGreaterThan(0))
    act(() => onlineManager.setOnline(false))
    fireEvent.click(screen.getByRole('button', { name: '판 시작' }))
    expect(await screen.findByText('인터넷이 연결되면 바로 저장돼요')).toBeTruthy()
    expect(calls.filter((c) => c.url.endsWith('/api/prep/plans'))).toHaveLength(0)
    // 빨강 오류 글이 아님 (회색 안내)
    expect(screen.getByText('인터넷이 연결되면 바로 저장돼요').closest('[role="alert"]')).toBeNull()
    act(() => onlineManager.setOnline(true))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.containers), { timeout: 3000 })
    expect(calls.filter((c) => c.url.endsWith('/api/prep/plans'))).toHaveLength(1)
  })

  it('판 시작이 401(로그인 풀림 · 탈퇴 뒤 남은 로그인): 알림 띠에 "다시 로그인" → 01 다시 로그인, 둘러본 값은 그대로', async () => {
    window.localStorage.setItem('mealprep.devLogin', 'tester-a')
    savePlanDraft({ mealDates: draftDays, containerCount: 2 })
    startStatus = 401
    const router = renderAt(PATHS.planCount)
    await screen.findByText('첫 판이라 고른 날 수만큼 안내해요.')
    fireEvent.click(screen.getByRole('button', { name: '판 시작' }))
    expect(await screen.findByText('다시 로그인해 주세요')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '다시 로그인' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.start))
    expect(await screen.findByText('01 화면 · 다시 로그인')).toBeTruthy()
    expect(window.localStorage.getItem('mealprep.devLogin')).toBeNull()
    expect(loadPlanDraft()?.containerCount).toBe(2)
  })
})

describe('03 판 시작 가능 여부는 들어올 때 최신 P03으로 (GAP-13, 브라우저 시험 1회차)', () => {
  const draftDays = [addDays(t, 1), addDays(t, 2), addDays(t, 3)]
  const ranges = { mealDays: { min: 1, max: 14 }, containerCount: { min: 1, max: 28 } }
  const guideCalls = () => calls.filter((c) => c.url.endsWith('/api/prep/plan-guide'))

  it('지난 판이 진행 중일 때 받아 둔 P03(10분 안)이 남아 있어도, 03에 들어오면 다시 받아 판 시작을 보여 줌', async () => {
    window.localStorage.setItem('mealprep.devLogin', 'tester-a')
    savePlanDraft({ mealDates: draftDays, containerCount: null })
    const client = createQueryClient()
    // 같은 세션에서 앞 판 진행 중에 받아 둔 안내 (방금 받음 = 10분 캐시 안)
    client.setQueryData(queryKeys.planGuide('tester-a'), { guideRuleNo: 1, baseContainerCount: null, ranges, inProgressPlanId: 77 })
    renderAt(PATHS.planCount, client)
    expect(await screen.findByRole('button', { name: '판 시작' })).toBeTruthy()
    expect(screen.queryByText('진행 중인 판이 있어요')).toBeNull()
    expect(guideCalls()).toHaveLength(1)
  })

  it('받아 둔 P03이 오래된 값이면 새 값이 오기 전에는 막지 않고, 그사이 누른 판 시작은 새 P03을 받은 뒤 보냄', async () => {
    window.localStorage.setItem('mealprep.devLogin', 'tester-a')
    savePlanDraft({ mealDates: draftDays, containerCount: null })
    const client = createQueryClient()
    client.setQueryData(queryKeys.planGuide('tester-a'), { guideRuleNo: 1, baseContainerCount: null, ranges, inProgressPlanId: 77 })
    const router = renderAt(PATHS.planCount, client)
    // 첫 그림: 새 P03을 받는 중 → 받아 둔 진행 중 판(77)으로 막지 않음
    expect(screen.queryByText('진행 중인 판이 있어요')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '판 시작' }))
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/api/prep/plans'))).toBe(true))
    const order = calls.map((c) => c.url).filter((u) => u.endsWith('/plan-guide') || u.endsWith('/api/prep/plans'))
    expect(order[0]).toMatch(/plan-guide$/)
    expect(order.indexOf('http://prep.test/api/prep/plans')).toBeGreaterThan(0)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.containers), { timeout: 3000 })
  })

  it('받는 중에 판 시작을 눌렀는데 새 P03이 진행 중 판이 있다고 하면 P06을 보내지 않고 안내만', async () => {
    window.localStorage.setItem('mealprep.devLogin', 'tester-a')
    savePlanDraft({ mealDates: draftDays, containerCount: null })
    guideInProgress = 88
    const client = createQueryClient()
    client.setQueryData(queryKeys.planGuide('tester-a'), { guideRuleNo: 1, baseContainerCount: null, ranges, inProgressPlanId: null })
    const router = renderAt(PATHS.planCount, client)
    fireEvent.click(screen.getByRole('button', { name: '판 시작' }))
    expect(await screen.findByText('진행 중인 판이 있어요')).toBeTruthy()
    expect(calls.filter((c) => c.url.endsWith('/api/prep/plans'))).toHaveLength(0)
    expect(router.state.location.pathname).toBe(PATHS.planCount)
  })

  it('서버가 정말 진행 중인 판이 있다고 하면 그대로 막음 (지금처럼)', async () => {
    window.localStorage.setItem('mealprep.devLogin', 'tester-a')
    savePlanDraft({ mealDates: draftDays, containerCount: null })
    guideInProgress = 88
    renderAt(PATHS.planCount)
    expect(await screen.findByText('진행 중인 판이 있어요')).toBeTruthy()
    expect(screen.getByRole('button', { name: '오늘로 가기' })).toBeTruthy()
  })

  it('판 시작 성공 뒤 08로 넘어가기 전 "진행 중인 판이 있어요"가 깜빡이지 않음 (방금 시작한 내 판)', async () => {
    window.localStorage.setItem('mealprep.devLogin', 'tester-a')
    savePlanDraft({ mealDates: draftDays, containerCount: null })
    const router = renderAt(PATHS.planCount)
    fireEvent.click(await screen.findByRole('button', { name: '판 시작' }))
    // 판 시작(P06) 뒤 P03을 다시 받음 → 진행 중 판 = 방금 만든 1043
    await waitFor(() => {
      const urls = calls.map((c) => c.url)
      const startAt = urls.indexOf('http://prep.test/api/prep/plans')
      expect(startAt).toBeGreaterThanOrEqual(0)
      expect(urls.slice(startAt + 1).some((u) => u.endsWith('/plan-guide'))).toBe(true)
    })
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByText('진행 중인 판이 있어요')).toBeNull()
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.containers), { timeout: 3000 })
  })
})

describe('09 내 메뉴 이름 적기', () => {
  function renderSheet(onSaved = vi.fn()) {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <FeedbackProvider>
          <MyMenuSheet open planId={1043} onSaved={onSaved} onDismiss={() => undefined} />
        </FeedbackProvider>
      </QueryClientProvider>,
    )
    return onSaved
  }

  it('빈 이름 · 21자째 문구, 건강 정보 안내는 늘 보임', async () => {
    renderSheet()
    expect(screen.getByText('질환·알레르기 같은 건강 정보는 적지 않아요.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    expect(await screen.findByText('메뉴 이름을 한 글자 이상 적어 주세요')).toBeTruthy()
    const input = screen.getByRole('textbox', { name: '내 메뉴 이름' }) as HTMLInputElement
    fireEvent.change(input, { target: { value: '가'.repeat(21) } })
    expect(input.value).toBe('가'.repeat(20))
    expect(await screen.findByText('20자까지 적을 수 있어요')).toBeTruthy()
    expect(calls.filter((c) => c.url.endsWith('/my-menus'))).toHaveLength(0)
  })

  it('저장 실패면 이름은 칸에 그대로, 다시 누르면 같은 키로 보내고 성공하면 알려 줌', async () => {
    myMenuStatus = 503
    const onSaved = renderSheet()
    const input = screen.getByRole('textbox', { name: '내 메뉴 이름' }) as HTMLInputElement
    fireEvent.change(input, { target: { value: '  엄마표 제육 ' } })
    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    expect(await screen.findByText('저장하지 못했어요. 다시 눌러 주세요')).toBeTruthy()
    expect(input.value).toBe('  엄마표 제육 ')
    myMenuStatus = 200
    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ myMenuId: 91, name: '엄마표 제육' }))
    const sent = calls.filter((c) => c.url.endsWith('/my-menus'))
    expect(sent).toHaveLength(2)
    expect(sent[0].url).toBe('http://prep.test/api/prep/plans/1043/my-menus')
    expect(sent[0].body).toEqual({ name: '엄마표 제육' })
    expect(sent[0].key).toBe(sent[1].key)
  })
})
