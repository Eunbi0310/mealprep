import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { configure } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import { closeDeviceDb } from '@/services/device/db'
import { savePhoto } from '@/services/device/photoStore'
import { resetOutboxMirror } from '@/services/outbox/outboxStore'
import { resetOutboxSync } from '@/services/outbox/outboxSync'
import { createQueryClient } from '@/store'
import { addDays, todayKst } from '@/utils/kstDate'
import { addMonths, monthStartOf } from '@/domain/history/month'
import HistoryPage from './HistoryPage'

// 병렬 실행으로 느려져도 흔들리지 않게 기다림 값을 넉넉히 (기본 1초)
configure({ asyncUtilTimeout: 5000 })

const t = todayKst()
const dayA = addDays(t, -1)
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
let noPlanToday: Record<string, unknown> = { status: 'NO_PLAN', planId: null, lastPlanId: 40, returnContainers: [], appNotices: [], nextPlanDate: null }
const result40 = {
  planId: 40,
  noContainerRecord: false,
  mealDates: [dayA],
  menus: [],
  numbers: { madeCount: 3, eatenCount: 2, notEatenCount: 1, safeDiscardCount: 0, blankCount: 0, completionRate: 0.67 },
  nextSchedule: { scheduledDate: null },
  cheerMessageType: 'EATEN_FIRST',
}

let fail: Set<string>
let ended: unknown
let firstStart: string | null
let recorded: string[]
let calls: string[]

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => undefined
})

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  await closeDeviceDb()
  resetOutboxMirror()
  resetOutboxSync()
  window.__runtime_config__ = { PREP_HOST: 'http://prep.test', RECIPE_HOST: 'http://recipe.test', AUTH_MODE: 'dev', DEV_USER_SUB: 'tester-h', APP_VERSION: '0.1.0' }
  fail = new Set()
  noPlanToday = { status: 'NO_PLAN', planId: null, lastPlanId: 40, returnContainers: [], appNotices: [], nextPlanDate: null }
  calls = []
  firstStart = addDays(t, -40)
  recorded = [dayA]
  ended = {
    plans: [
      { planId: 40, startDate: addDays(t, -3), endDate: addDays(t, -1), menuNames: ['카레'], madeCount: 3, eatenCount: 2 },
      { planId: 30, startDate: addDays(t, -20), endDate: addDays(t, -15), menuNames: ['제육볶음', '두부조림'], madeCount: 5, eatenCount: 4 },
    ],
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url)
      for (const f of fail) if (url.includes(f)) return json(500, { code: 'INTERNAL_ERROR', message: 'x', details: [], context: null })
      if (url.endsWith('/api/prep/today')) return json(200, noPlanToday)
      if (url.includes('/api/prep/calendar/')) {
        return json(200, {
          date: dayA,
          containers: [
            { planId: 40, containerId: 1, menuName: '카레', status: 'EATEN' },
            { planId: 40, containerId: 2, menuName: '카레', status: 'NOT_EATEN' },
          ],
        })
      }
      if (url.includes('/api/prep/calendar')) return json(200, { firstPlanStartDate: firstStart, recordedDates: recorded.filter((d) => url.includes(`from=${monthStartOf(d)}`)) })
      if (url.includes('/api/prep/plans?status=ended')) return json(200, ended)
      if (url.includes('/api/prep/plans/40/result')) return json(200, result40)
      if (url.endsWith('/api/prep/challenges')) return json(200, { challenges: [] })
      return json(404, { code: 'PLAN_NOT_FOUND', message: '없음', details: [], context: null })
    }),
  )
})

let client: ReturnType<typeof createQueryClient>

afterEach(async () => {
  cleanup()
  await client.cancelQueries()
  client.clear()
  await new Promise((r) => setTimeout(r, 50))
  resetOutboxSync()
  delete window.__runtime_config__
})

function renderPage() {
  const router = createMemoryRouter([{ path: '/history', element: <HistoryPage /> }, { path: '/review/result', element: <p>결과 화면</p> }], { initialEntries: ['/history'] })
  client = createQueryClient()
  return render(
    <QueryClientProvider client={client}>
      <FeedbackProvider>
        <RouterProvider router={router} />
      </FeedbackProvider>
    </QueryClientProvider>,
  )
}

describe('20 돌아보기 - 달력', () => {
  it('이번 달 달력이 보이고 기록 있는 날에 먹은 통 수가 붙음', async () => {
    // 어제가 이번 달 1일이면 지난달이라 이번 달에 기록이 없을 수 있음 → 이번 달에 있는 날만 검사
    recorded = [t]
    renderPage()
    const day = await screen.findByRole('button', { name: /1통 먹음.*눌러서 기록 보기/ })
    expect(day).toBeTruthy()
    expect(screen.getByRole('button', { name: '다음 달' }).hasAttribute('disabled')).toBe(true)
  })

  it('이전 달로 옮기면 그 달 기록을 다시 묻고, 첫 판 시작한 달 앞으로는 못 감', async () => {
    firstStart = addDays(monthStartOf(t), -1) // 지난달 마지막 날
    renderPage()
    const prev = await screen.findByRole('button', { name: '이전 달' })
    await waitFor(() => expect(prev.hasAttribute('disabled')).toBe(false))
    fireEvent.click(prev)
    await waitFor(() => expect(calls.some((u) => u.includes(`from=${addMonths(monthStartOf(t), -1)}`))).toBe(true))
    expect(screen.getByRole('button', { name: '이전 달' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: '다음 달' }).hasAttribute('disabled')).toBe(false)
  })

  it('기록 있는 날을 누르면 그날 통 상태와 기기 사진이 아래 창에 보임', async () => {
    recorded = [t]
    await savePhoto({ key: 'tester-h:40:1', sub: 'tester-h', planId: 40, containerId: 1, blob: new Blob(['p'], { type: 'image/jpeg' }), width: 10, height: 10, savedAt: new Date().toISOString() })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /눌러서 기록 보기/ }))
    await screen.findByText('사진')
    const dialog = document.querySelector('dialog.history-day-sheet') as HTMLElement
    expect(await within(dialog).findByText('2통 중 1통 먹음')).toBeTruthy()
    expect(within(dialog).getByText(/1번째 통 · 카레/)).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: /1번째 통, 카레, 내가 남긴 사진, 크게 보기/ })).toBeTruthy()
  })

  it('사진이 없는 날은 "남긴 사진이 없어요"', async () => {
    recorded = [t]
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /눌러서 기록 보기/ }))
    expect(await screen.findByText('이날 남긴 사진이 없어요.')).toBeTruthy()
  })

  it('그날 기록을 못 받으면 아래 창에 다시 눌러 달라는 말', async () => {
    recorded = [t]
    fail.add('/api/prep/calendar/')
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /눌러서 기록 보기/ }))
    expect(await screen.findByText(/그날 기록을 못 불러왔어요/)).toBeTruthy()
  })

  it('판이 한 번도 없으면 달력을 그리지 않음', async () => {
    firstStart = null
    recorded = []
    noPlanToday = { ...noPlanToday, lastPlanId: null }
    renderPage()
    await screen.findByText('첫 판을 마치면 여기에서 돌아볼 수 있어요')
    expect(screen.queryByRole('button', { name: '이전 달' })).toBeNull()
  })
})

describe('20 돌아보기 - 지난 판 목록', () => {
  it('최근 판 결과 카드는 그대로 있고, 목록에는 그 판을 뺀 이전 판 카드가 나옴', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: '이전 판' })).toBeTruthy()
    const cards = screen.getAllByRole('link', { name: /판 결과 보기/ })
    // 위: 최근 판 결과 카드, 아래: 이전 판(30) 카드 한 장
    expect(cards).toHaveLength(2)
    expect(screen.getByRole('link', { name: /5통 중 4통 먹음 \(80%\), 제육볶음, 두부조림/ }).getAttribute('href')).toBe('/review/result?planId=30')
  })

  it('목록을 못 받아도 달력과 최근 판 결과는 그대로 보임', async () => {
    fail.add('/api/prep/plans?status=ended')
    renderPage()
    await screen.findByRole('button', { name: '이전 달' })
    expect(await screen.findByRole('link', { name: /판 결과 보기/ })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: '이전 판' })).toBeNull()
  })

  it('만든 통 수가 0인 판은 완료율 없이 안내 글', async () => {
    ended = { plans: [{ planId: 30, startDate: addDays(t, -20), endDate: addDays(t, -15), menuNames: [], madeCount: 0, eatenCount: 0 }] }
    renderPage()
    expect(await screen.findByRole('link', { name: /만든 통 수를 적지 않은 판/ })).toBeTruthy()
  })
})
