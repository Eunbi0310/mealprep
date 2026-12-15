import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import type { TodayResponse } from '@/domain/plan/types'
import { OutboxSyncBridge } from '@/hooks/OutboxSyncBridge'
import PlanDaysPage from '@/pages/planNew/PlanDaysPage'
import { PATHS } from '@/router/screens'
import { closeDeviceDb } from '@/services/device/db'
import { addOutboxItem, resetOutboxMirror } from '@/services/outbox/outboxStore'
import { resetOutboxSync } from '@/services/outbox/outboxSync'
import { createQueryClient } from '@/store'
import { addDays, formatDate, todayKst } from '@/utils/kstDate'
import ReviewResultPage from './ReviewResultPage'

/**
 * 17 → 18 다음 판 날짜 (D-45 + 제품 검증 1차 M2): 화면 숫자는 오늘부터, 서버로는 판 끝난 날부터
 * - 판 끝난 날 = 오늘 − elapsed, P20 minDays = max(1, elapsed) (서버 D-45 규칙과 같게 흉내)
 * - 보낸 days = 화면 n + elapsed. 예정일(판 끝난 날 + days) = 오늘 + n
 * - P22 400 OUT_OF_RANGE context.minDays → 최소를 올리고 서버 문구
 * - 18 "새 판 짜기" → 02 뒤로도 같은 변환
 */
const t = todayKst()
const DEFAULT_DAYS = 7

function endedToday(endedDate: string): TodayResponse {
  return {
    status: 'ENDED',
    planId: 7,
    returnContainers: [],
    appNotices: [],
    todayContainer: null,
    progress: { madeCount: 2, eatenCount: 1, remainingCount: 0 },
    planEndSummary: { endedDate, madeCount: 2, blankCount: 0 },
    nextPlanDate: null,
    lastPlanId: 7,
    plan: {
      planId: 7,
      status: 'ENDED',
      mealDates: [addDays(endedDate, -1), endedDate],
      myMenus: [],
      containers: [
        { containerId: 1, mealDayOrder: 1, status: 'EATEN', checkedDate: addDays(endedDate, -1), challengePhotoId: null, menu: null },
        { containerId: 2, mealDayOrder: 2, status: 'NOT_EATEN', checkedDate: endedDate, challengePhotoId: null, menu: null },
      ],
    },
  } as TodayResponse
}

/** P20 챌린지 완주 값 (UFR-PREP-380) */
let challengeCase: { completed: boolean | null; noRecord: boolean }

function result(minDays: number) {
  return {
    planId: 7,
    noContainerRecord: challengeCase.noRecord,
    mealDates: [],
    menus: [],
    numbers: { madeCount: 2, eatenCount: 1, notEatenCount: 1, safeDiscardCount: 0, blankCount: 0, completionRate: 0.5 },
    cheerMessageType: 'EATEN_FIRST',
    personalStandard: standard,
    nextSchedule: { defaultDays: DEFAULT_DAYS, minDays, scheduledDate: null, firstDays: null },
    challengeCompleted: challengeCase.completed,
  }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** 판이 끝난 뒤 지난 날 수 (오늘 − 판 끝난 날) */
let elapsed: number
/** P20 minDays를 따로 정할 때 (없으면 max(1, elapsed)) */
let minDaysOverride: number | null
let puts: Array<{ days: number }>
/** P20 personalStandard (없으면 null) */
let standard: unknown
/** P17 이미 남긴 답 (없으면 null) */
let existingAnswers: unknown
/** P19 응답의 standardChange */
let reflectionChange: 'SET' | 'UPDATED'
let reflectionPosts: number
/** P22 응답을 바꿔 끼움 (없으면 200) */
let putReply: ((days: number) => Response) | null

beforeAll(() => {
  // jsdom에는 dialog.showModal이 없음 → open 속성만 붙임 (PlanNew.test와 같음)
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
  sessionStorage.clear()
  window.__runtime_config__ = {
    PREP_HOST: 'http://prep.test',
    RECIPE_HOST: 'http://recipe.test',
    AUTH_MODE: 'dev',
    DEV_USER_SUB: 'tester-a',
    APP_VERSION: '0.1.0',
  }
  puts = []
  challengeCase = { completed: null, noRecord: false }
  putReply = null
  elapsed = 1
  minDaysOverride = null
  standard = null
  existingAnswers = null
  reflectionChange = 'SET'
  reflectionPosts = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const endedDate = addDays(t, -elapsed)
      const minDays = minDaysOverride ?? Math.max(1, elapsed)
      if (url.endsWith('/api/prep/today')) return json(200, endedToday(endedDate))
      if (url.endsWith('/api/prep/plans/7/result')) return json(200, result(minDays))
      if (url.endsWith('/api/prep/plans/7/next-schedule')) {
        const days = (JSON.parse(String(init.body)) as { days: number }).days
        puts.push({ days })
        if (putReply) return putReply(days)
        return json(200, { scheduledDate: addDays(endedDate, days), firstDays: days, currentDays: days, postponeCount: 0, askNotificationConsent: false })
      }
      if (url.endsWith('/api/prep/plans/7/reflection')) {
        reflectionPosts += 1
        return json(200, { replayed: false, standardChange: reflectionChange, personalStandard: standard })
      }
      if (url.endsWith('/api/prep/plans/7/review')) {
        return json(200, { planId: 7, noContainerRecord: false, blankContainers: [], reasonTargets: [], presetReasons: [], askPortion: false, existingAnswers })
      }
      if (url.includes('/api/prep/calendar')) return json(200, { firstPlanStartDate: null, recordedDates: [] })
      if (url.endsWith('/api/prep/plan-guide')) return json(200, { ranges: { mealDays: { min: 1, max: 14 }, containerCount: { min: 1, max: 28 } } })
      return json(404, { code: 'PLAN_NOT_FOUND', message: '없음', details: [], context: null })
    }),
  )
})

afterEach(() => {
  cleanup()
  delete window.__runtime_config__
  delete window.dataLayer
})

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function renderResult() {
  const router = createMemoryRouter(
    [
      { path: PATHS.today, element: <Where /> },
      { path: PATHS.reviewResult, element: <ReviewResultPage /> },
      { path: PATHS.planDays, element: <PlanDaysPage /> },
    ],
    { initialEntries: [PATHS.today, PATHS.reviewResult], initialIndex: 1 },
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

async function openSheet() {
  const cta = await screen.findByRole('button', { name: '다음 판 정하기' })
  await waitFor(() => expect((cta as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(cta)
  return document.getElementById('sheet-next') as HTMLDialogElement
}

const dismiss = (sheet: HTMLDialogElement) => fireEvent(sheet, new Event('cancel', { cancelable: true }))
const dayInput = () => screen.getByRole('textbox', { name: /다음 판까지 일수/ }) as HTMLInputElement

/** 서버 규칙 대조 (D-44 · D-45): 1 ~ 60, minDays 이상, 예정일 = 판 끝난 날 + days가 오늘 이후 */
function expectServerRule(days: number) {
  const minDays = minDaysOverride ?? Math.max(1, elapsed)
  expect(days).toBeGreaterThanOrEqual(1)
  expect(days).toBeLessThanOrEqual(60)
  expect(days).toBeGreaterThanOrEqual(minDays)
  expect(addDays(addDays(t, -elapsed), days) >= t).toBe(true)
}

describe('이벤트', () => {
  it('판 결과는 다시 들어와도 한 번만, 다음 판은 서버로 보낸 일수. 판 번호 · 날짜는 없음', async () => {
    window.__runtime_config__ = { ...window.__runtime_config__, GTM_ID: 'GTM-TEST1' }
    window.dataLayer = []
    const sent = () => (window.dataLayer ?? []).filter((x) => (x as { event?: string }).event)
    const resultView = { event: 'plan_result_view', event_params: { made_count: 2, eaten_count: 1, completion_rate: 50, opened_from: 'flow', site: 'app' } }
    renderResult()
    await waitFor(() => expect(sent()).toEqual([resultView]))
    cleanup()
    renderResult()
    dismiss(await openSheet())
    await waitFor(() => expect(puts).toHaveLength(1))
    await waitFor(() => expect(sent()).toEqual([resultView, { event: 'next_plan_set', event_params: { days: puts[0].days, site: 'app' } }]))
  })
})

describe('18 다음 판 날짜: 화면은 오늘부터, 서버로는 판 끝난 날부터 (M2)', () => {
  it('지난 날 0 (오늘 끝남): 화면 1 ~ 60, 처음 7일 뒤 = 오늘 + 7, 닫으면 P22 7일', async () => {
    elapsed = 0
    const router = renderResult()
    expect(await screen.findByText(`다음 판은 7일 뒤 · ${formatDate(addDays(t, 7))}`)).toBeTruthy()
    const sheet = await openSheet()
    expect(dayInput().value).toBe('7')
    expect(screen.getAllByText('1일부터 60일 사이로 정해 주세요.').length).toBeGreaterThan(0)
    dismiss(sheet)
    await waitFor(() => expect(puts).toEqual([{ days: 7 }]))
    expectServerRule(7)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
  })

  it('지난 날 2: "2일 뒤"는 오늘이 아니라 모레, 화면 0(오늘) ~ 58, "그날 시작할게요" → P22 2 + 2 = 4일', async () => {
    elapsed = 2
    renderResult()
    await openSheet()
    expect(dayInput().value).toBe('7')
    expect(screen.getAllByText('오늘부터 58일 뒤 사이로 정해 주세요.').length).toBeGreaterThan(0)
    fireEvent.change(dayInput(), { target: { value: '2' } })
    fireEvent.blur(dayInput())
    expect(await screen.findByText(formatDate(addDays(t, 2)))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '그날 시작할게요' }))
    await waitFor(() => expect(puts).toEqual([{ days: 4 }]))
    expectServerRule(4)
  })

  it('지난 날 2: 0까지 내리면 "오늘", 보낸 days = 2 (= minDays)', async () => {
    elapsed = 2
    renderResult()
    await openSheet()
    fireEvent.change(dayInput(), { target: { value: '0' } })
    fireEvent.blur(dayInput())
    expect(await screen.findByText(`오늘 · ${formatDate(t)}`)).toBeTruthy()
    // 0 아래는 받지 않음
    fireEvent.click(screen.getByRole('button', { name: '다음 판까지 일수 1 줄이기' }))
    expect(dayInput().value).toBe('0')
    fireEvent.click(screen.getByRole('button', { name: '그날 시작할게요' }))
    await waitFor(() => expect(puts).toEqual([{ days: 2 }]))
    expectServerRule(2)
  })

  it('지난 날 10 (옛 화면에서 "10일 뒤"가 오늘이던 경우): 처음 7일 뒤 = 오늘 + 7, 닫으면 P22 17일', async () => {
    elapsed = 10
    const router = renderResult()
    expect(await screen.findByText(`다음 판은 7일 뒤 · ${formatDate(addDays(t, 7))}`)).toBeTruthy()
    const sheet = await openSheet()
    expect(screen.getAllByText('오늘부터 50일 뒤 사이로 정해 주세요.').length).toBeGreaterThan(0)
    fireEvent.change(dayInput(), { target: { value: '10' } })
    fireEvent.blur(dayInput())
    expect(await screen.findByText(formatDate(addDays(t, 10)))).toBeTruthy()
    fireEvent.change(dayInput(), { target: { value: '7' } })
    fireEvent.blur(dayInput())
    dismiss(sheet)
    await waitFor(() => expect(puts).toEqual([{ days: 17 }]))
    expectServerRule(17)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
  })

  it('지난 날 59: 화면 0 ~ 1만, 기본 7은 범위 밖이라 처음 값 1, 닫으면 P22 안 부르고 10', async () => {
    elapsed = 59
    const router = renderResult()
    const sheet = await openSheet()
    expect(dayInput().value).toBe('1')
    expect(screen.getAllByText('오늘부터 1일 뒤 사이로 정해 주세요.').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: '다음 판까지 일수 1 늘리기' }))
    expect(dayInput().value).toBe('1')
    dismiss(sheet)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
    expect(puts).toEqual([])
  })

  it('지난 날 59: "그날 시작할게요" → P22 60일 (범위 최대)', async () => {
    elapsed = 59
    renderResult()
    await openSheet()
    fireEvent.click(screen.getByRole('button', { name: '그날 시작할게요' }))
    await waitFor(() => expect(puts).toEqual([{ days: 60 }]))
    expectServerRule(60)
  })

  it('지난 날 60: 오늘만 고를 수 있음, P22 60일', async () => {
    elapsed = 60
    renderResult()
    await openSheet()
    expect(dayInput().value).toBe('0')
    expect(screen.getAllByText('오늘로만 정할 수 있어요.').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: '그날 시작할게요' }))
    await waitFor(() => expect(puts).toEqual([{ days: 60 }]))
    expectServerRule(60)
  })

  it('지난 날 61: "쉬었다가 할래요"·다음 판 줄 숨기고 "오늘 바로 새 판" 한 줄. 닫으면 P22 안 부르고 10', async () => {
    elapsed = 61
    const router = renderResult()
    const sheet = await openSheet()
    expect(screen.getByRole('button', { name: '새 판 짜기' })).toBeTruthy()
    expect(screen.getByText('지난 판이 끝난 지 오래돼 오늘 바로 새 판을 짜요')).toBeTruthy()
    expect(screen.queryByText('쉬었다가 할래요')).toBeNull()
    expect(screen.queryByRole('button', { name: '그날 시작할게요' })).toBeNull()
    expect(screen.queryByText(/다음 판은 (오늘|\d+일 뒤)/)).toBeNull()
    dismiss(sheet)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
    expect(puts).toEqual([])
  })

  it('minDays 10인데 지난 날 2 (서버 최소가 더 큼): 화면 최소 8, 처음 값 8, 보낸 days 10', async () => {
    elapsed = 2
    minDaysOverride = 10
    renderResult()
    await openSheet()
    expect(dayInput().value).toBe('8')
    expect(screen.getAllByText('8일부터 58일 사이로 정해 주세요.').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: '그날 시작할게요' }))
    await waitFor(() => expect(puts).toEqual([{ days: 10 }]))
    expectServerRule(10)
  })

  it('P22 400 OUT_OF_RANGE context.minDays: 최소를 올리고 값도 올림, 서버 문구 표시. 다시 닫으면 P22 안 부름', async () => {
    elapsed = 2
    putReply = () =>
      json(400, {
        code: 'OUT_OF_RANGE',
        message: '12일부터 정할 수 있어요',
        details: [{ field: 'days', reason: '예정일이 오늘 이후가 되게 12일 이상이어야 함' }],
        context: { minDays: 12 },
      })
    const router = renderResult()
    const sheet = await openSheet()
    fireEvent.click(screen.getByRole('button', { name: '그날 시작할게요' }))
    expect(await screen.findByText('12일부터 정할 수 있어요')).toBeTruthy()
    // 서버 최소 12 → 화면 최소 10
    await waitFor(() => expect(dayInput().value).toBe('10'))
    expect(screen.getAllByText('10일부터 58일 사이로 정해 주세요.').length).toBeGreaterThan(0)
    expect(puts).toEqual([{ days: 9 }])
    dismiss(sheet)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
    expect(puts).toEqual([{ days: 9 }])
  })
})

describe('18 "새 판 짜기" → 02 뒤로 (D-23 + D-45 + M2 같은 변환)', () => {
  async function goPlanDaysAndBack() {
    const router = renderResult()
    await openSheet()
    fireEvent.click(screen.getByRole('button', { name: '새 판 짜기' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.planDays))
    expect(puts).toEqual([])
    fireEvent.click(await screen.findByRole('button', { name: '뒤로' }))
    return router
  }

  it('지난 날 0: 뒤로 → P22 기본 7일 → 10', async () => {
    elapsed = 0
    const router = await goPlanDaysAndBack()
    await waitFor(() => expect(puts).toEqual([{ days: 7 }]))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
  })

  it('지난 날 3: 뒤로 → P22 7 + 3 = 10일 (예정일 = 오늘 + 7)', async () => {
    elapsed = 3
    const router = await goPlanDaysAndBack()
    await waitFor(() => expect(puts).toEqual([{ days: 10 }]))
    expectServerRule(10)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
  })

  it('지난 날 54 (기본 7일 뒤가 범위 밖): 뒤로 → P22 안 부르고 10', async () => {
    elapsed = 54
    const router = await goPlanDaysAndBack()
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
    expect(puts).toEqual([])
  })

  it('그사이 날이 바뀌어 P22가 400 context.minDays: 정하지 않은 채 10', async () => {
    elapsed = 0
    putReply = () => json(400, { code: 'OUT_OF_RANGE', message: '8일부터 정할 수 있어요', details: [], context: { minDays: 8 } })
    const router = await goPlanDaysAndBack()
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
    expect(puts).toEqual([{ days: 7 }])
  })
})

describe('17 나만의 기준 카드: 제목은 P19 정해짐·고쳐짐, 까닭은 통 수를 바꾼 것만 (M4 · m-6 · m-7)', () => {
  /** 16에서 보낸 까닭 · 양 답이 보낼 목록에 남은 채 17로 옴 → 보내고 받은 정해짐·고쳐짐을 씀 */
  async function renderAfterReflection() {
    await addOutboxItem('tester-a', { kind: 'reflection', planId: 7, body: {} })
    sessionStorage.setItem('mealprep.review.7', JSON.stringify({ flow: true }))
    return renderResult()
  }

  it('둘째 판 5 → 6통 (UPDATED, 모자랐음): "고쳐졌어요" + "양이 모자랐다고 한 판 2통 → 6통"', async () => {
    standard = { nextContainerCount: 6, ruleNo: 3, changedReasons: ['NOT_ENOUGH'], basePlanId: 7, menuPair: null }
    reflectionChange = 'UPDATED'
    await renderAfterReflection()
    expect(await screen.findByText('나만의 기준이 고쳐졌어요')).toBeTruthy()
    expect(screen.queryByText('나만의 기준이 정해졌어요')).toBeNull()
    expect(screen.getByText('양이 모자랐다고 한 판 2통 → 6통')).toBeTruthy()
    expect(reflectionPosts).toBe(1)
  })

  it('첫 판 (SET, 양이 많아 남음 1개 + 상함): "정해졌어요" + "양이 많아 남은 통 1개 → 1통", 상함은 빠짐', async () => {
    standard = { nextContainerCount: 1, ruleNo: 2, changedReasons: ['TOO_MUCH', 'LOOKED_SPOILED'], basePlanId: 7, menuPair: null }
    existingAnswers = { containerAnswers: [{ containerId: 2, answer: 'TOO_MUCH' }], portionAnswer: null }
    reflectionChange = 'SET'
    await renderAfterReflection()
    expect(await screen.findByText('나만의 기준이 정해졌어요')).toBeTruthy()
    expect(await screen.findByText('양이 많아 남은 통 1개 → 1통')).toBeTruthy()
    expect(screen.queryByText(/상함이 보인 통/)).toBeNull()
  })

  it('첫 판 까닭 넘어감 (SET, 규칙 5): "이번 판 2통을 다음 판 기준으로" — "지난 기준" 없음', async () => {
    standard = { nextContainerCount: 2, ruleNo: 5, changedReasons: ['ALL_SKIPPED'], basePlanId: 7, menuPair: null }
    reflectionChange = 'SET'
    await renderAfterReflection()
    expect(await screen.findByText('까닭을 남기지 않아 이번 판 2통을 다음 판 기준으로 둬요')).toBeTruthy()
    expect(screen.queryByText(/지난 기준/)).toBeNull()
  })
})

describe('17 챌린지 완주 표시 (UFR-PREP-380)', () => {
  beforeEach(() => {
    elapsed = 0
  })

  it('완주 true: "챌린지 완주" 카드가 보임', async () => {
    challengeCase = { completed: true, noRecord: false }
    renderResult()
    const notice = await screen.findByTestId('challenge-notice')
    expect(notice.textContent).toContain('챌린지 완주')
    expect(notice.className).toContain('is-good')
  })

  it('완주 false + 빈칸 남음: 완주 아님 + 다음 챌린지 안내, 탓하는 말 없음', async () => {
    challengeCase = { completed: false, noRecord: false }
    renderResult()
    const notice = await screen.findByTestId('challenge-notice')
    expect(notice.textContent).toContain('완주로 세지 못했어요')
    expect(notice.textContent).toContain('다음 챌린지에서 다시 해 봐요')
    expect(notice.className).not.toContain('is-good')
  })

  it('완주 false + 통 기록 없음: "다음 판은 만든 통 수부터 적어 봐요"', async () => {
    challengeCase = { completed: false, noRecord: true }
    renderResult()
    const notice = await screen.findByTestId('challenge-notice')
    expect(notice.textContent).toContain('다음 판은 만든 통 수부터 적어 봐요')
  })

  it('챌린지 판이 아니면(null) 아무것도 안 보임', async () => {
    challengeCase = { completed: null, noRecord: false }
    renderResult()
    expect(await screen.findByText('이번 판 결과')).toBeTruthy()
    expect(screen.queryByTestId('challenge-notice')).toBeNull()
  })
})

describe('17 판 결과 고치기 (P21, UFR-PREP-350)', () => {
  let patches: Array<{ key: string | null; body: { containerId: number; newStatus: string } }>
  let patchReply: (() => Response) | null

  beforeEach(() => {
    patches = []
    patchReply = null
    const base = vi.mocked(fetch).getMockImplementation() as (url: string, init: RequestInit) => Promise<Response>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        if (url.endsWith('/api/prep/plans/7/result') && init?.method === 'PATCH') {
          patches.push({ key: new Headers(init.headers).get('Idempotency-Key'), body: JSON.parse(String(init.body)) })
          if (patchReply) return patchReply()
          return json(200, {
            numbers: { madeCount: 2, eatenCount: 2, notEatenCount: 0, safeDiscardCount: 0, blankCount: 0, completionRate: 1 },
            personalStandard: null,
            challengeCompleted: null,
            alreadyApplied: false,
          })
        }
        return base(url, init)
      }),
    )
  })

  function renderResult() {
    const router = createMemoryRouter([{ path: PATHS.reviewResult, element: <ReviewResultPage /> }], { initialEntries: [PATHS.reviewResult] })
    return render(
      <QueryClientProvider client={createQueryClient()}>
        <FeedbackProvider>
          <OutboxSyncBridge />
          <RouterProvider router={router} />
        </FeedbackProvider>
      </QueryClientProvider>,
    )
  }

  it('통을 골라 새 상태로 고치면 멱등 키와 함께 P21을 부르고 새 숫자가 보임', async () => {
    renderResult()
    fireEvent.click(await screen.findByRole('button', { name: /판 결과 고치기/ }))
    const eaten = await screen.findAllByRole('radio', { name: '먹음' })
    fireEvent.click(eaten[1])
    fireEvent.click(screen.getByRole('button', { name: '이렇게 고치기' }))
    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0].key).toBeTruthy()
    expect(patches[0].body).toEqual({ containerId: 2, newStatus: 'EATEN' })
    expect(await screen.findByText('판 결과를 고쳤어요')).toBeTruthy()
  })

  it('다음 판을 이미 시작해 409가 오면 탓하지 않는 말로 안내하고 창은 그대로', async () => {
    patchReply = () => json(409, { code: 'NEXT_PLAN_STARTED', message: '서버 문구', details: [], context: null })
    renderResult()
    fireEvent.click(await screen.findByRole('button', { name: /판 결과 고치기/ }))
    fireEvent.click((await screen.findAllByRole('radio', { name: '먹음' }))[1])
    fireEvent.click(screen.getByRole('button', { name: '이렇게 고치기' }))
    expect(await screen.findByText(/다음 판을 이미 시작해서 이 판 결과는 더 고칠 수 없어요/)).toBeTruthy()
  })
})
