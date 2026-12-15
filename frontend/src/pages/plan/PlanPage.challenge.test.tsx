import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configure } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import type { TodayResponse } from '@/domain/plan/types'
import { OutboxSyncBridge } from '@/hooks/OutboxSyncBridge'
import { resetPhotoSync } from '@/services/challenge/photoSync'
import { closeDeviceDb } from '@/services/device/db'
import { photoKey, savePhoto } from '@/services/device/photoStore'
import { resetOutboxMirror } from '@/services/outbox/outboxStore'
import { resetOutboxSync } from '@/services/outbox/outboxSync'
import { createQueryClient } from '@/store'
import { addDays, todayKst } from '@/utils/kstDate'
import PlanPage from './PlanPage'

// 병렬 실행으로 느려져도 흔들리지 않게 기다림 값을 넉넉히 (기본 1초)
configure({ asyncUtilTimeout: 5000 })

vi.mock('@/services/device/pickFile', () => ({
  pickImageFile: vi.fn(async () => new File(['raw'], 'a.jpg', { type: 'image/jpeg' })),
}))
vi.mock('@/services/device/photoResize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/device/photoResize')>()),
  shrinkPhoto: vi.fn(async () => ({ blob: new Blob(['shrunk'], { type: 'image/jpeg' }), width: 720, height: 540 })),
}))

const t = todayKst()

function plan(photoRequired: boolean): TodayResponse {
  return {
    status: 'IN_PROGRESS',
    planId: 7,
    returnContainers: [],
    appNotices: [],
    challengeId: photoRequired ? 31 : null,
    challengePhotoRequired: photoRequired,
    progress: { madeCount: 2, eatenCount: 0, remainingCount: 2 },
    todayContainer: { containerId: 1, mealDayOrder: 1, status: 'UNDECIDED', menu: null },
    plan: {
      planId: 7,
      status: 'IN_PROGRESS',
      mealDates: [t, addDays(t, 1)],
      myMenus: [],
      containers: [
        { containerId: 1, mealDayOrder: 1, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
        { containerId: 2, mealDayOrder: 2, status: 'NOT_EATEN', checkedDate: t, challengePhotoId: null, menu: null },
      ],
    },
  } as TodayResponse
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
let today: TodayResponse
let urls: string[]
let methods: string[]

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

beforeEach(async () => {
  // fake-indexeddb가 돌려주는 Blob 모양 값을 jsdom이 못 읽으므로 그림 주소 만들기는 흉내
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
  vi.stubGlobal('indexedDB', new IDBFactory())
  await closeDeviceDb()
  resetOutboxMirror()
  resetOutboxSync()
  resetPhotoSync()
  window.__runtime_config__ = { PREP_HOST: 'http://prep.test', RECIPE_HOST: 'http://recipe.test', AUTH_MODE: 'dev', DEV_USER_SUB: 'tester-b', APP_VERSION: '0.1.0' }
  urls = []
  methods = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      urls.push(url)
      methods.push(init?.method ?? 'GET')
      if (url.includes('/eaten-photo')) return json(200, { container: { containerId: 1, mealDayOrder: 1, status: 'EATEN' }, progress: { madeCount: 2, eatenCount: 2, remainingCount: 0 }, lateCheck: false, alreadyApplied: true, photoId: 700 })
      if (url.includes('/challenges/31/photos/600')) return new Response(new Blob(['serverimg'], { type: 'image/jpeg' }), { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
      if (url.endsWith('/api/prep/today')) return json(200, today)
      if (url.endsWith('/api/prep/plan-guide')) return json(200, { ranges: { mealDays: { min: 1, max: 14 }, containerCount: { min: 1, max: 28 } } })
      if (url.includes('/status-changes')) return json(200, { container: { containerId: 2, mealDayOrder: 2, status: 'EATEN' }, progress: { madeCount: 2, eatenCount: 1, remainingCount: 1 }, lateCheck: false, alreadyApplied: false })
      return json(404, { code: 'PLAN_NOT_FOUND', message: '없음', details: [], context: null })
    }),
  )
})

afterEach(() => {
  cleanup()
  resetOutboxSync()
  delete window.__runtime_config__
})

function renderPlan() {
  const router = createMemoryRouter([{ path: '/plan', element: <PlanPage /> }], { initialEntries: ['/plan'] })
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <FeedbackProvider>
        <OutboxSyncBridge />
        <RouterProvider router={router} />
      </FeedbackProvider>
    </QueryClientProvider>,
  )
}

describe('13 이번 판 - 챌린지 판', () => {
  it('못 먹음 통을 "먹음"으로 고치려 하면 바로 고치지 않고 먹음 사진 아래 창이 열림', async () => {
    today = plan(true)
    renderPlan()
    fireEvent.click(await screen.findByRole('button', { name: /2번째 통.*상태 고치기/ }))
    fireEvent.click(await screen.findByRole('button', { name: /^먹음/ }))
    expect(await screen.findByText('2번째 통 먹음 사진')).toBeTruthy()
    await new Promise((r) => setTimeout(r, 100))
    expect(urls.some((u) => u.includes('/status-changes'))).toBe(false)
  })

  it('챌린지 밖 판은 먹음으로 바로 고쳐짐 (아래 창 없음)', async () => {
    today = plan(false)
    renderPlan()
    fireEvent.click(await screen.findByRole('button', { name: /2번째 통.*상태 고치기/ }))
    fireEvent.click(await screen.findByRole('button', { name: /^먹음/ }))
    expect(screen.queryByText('2번째 통 먹음 사진')).toBeNull()
    await waitFor(() => expect(urls.some((u) => u.includes('/status-changes'))).toBe(true))
  })
})

describe('H-1 13 이번 판 - 연결된 판 먹음 통의 사진 칸', () => {
  const eatenPlan = () => {
    const base = plan(true)
    base.plan!.containers = [
      { containerId: 1, mealDayOrder: 1, status: 'EATEN', checkedDate: t, challengePhotoId: 500, menu: null },
      { containerId: 2, mealDayOrder: 2, status: 'EATEN', checkedDate: t, challengePhotoId: 600, menu: null },
    ]
    return base
  }

  it('내 기기 사진이 있으면 보이고 "사진 바꾸기"만 있음(사진 빼기 없음). 바꾸면 PUT eaten-photo, 먹은 상태는 그대로', async () => {
    today = eatenPlan()
    await savePhoto({ key: photoKey('tester-b', 7, 1), sub: 'tester-b', planId: 7, containerId: 1, blob: new Blob(['mine']), width: 1, height: 1, savedAt: '2027-02-01T00:00:00Z' })
    renderPlan()
    fireEvent.click(await screen.findByRole('button', { name: /^1번째 통.*사진 있음.*상태 고치기/ }))
    expect(await screen.findByRole('button', { name: '1번째 통 사진 바꾸기' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /사진 빼기/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '1번째 통 사진 바꾸기' }))
    fireEvent.click(await screen.findByRole('button', { name: '사진 고르기' }))
    await screen.findByRole('button', { name: '다른 사진 고르기' })
    fireEvent.click(screen.getByRole('button', { name: '반에 올리기' }))
    await waitFor(() => expect(urls.some((u) => u.endsWith('/plans/7/containers/1/eaten-photo'))).toBe(true))
    expect(urls.some((u) => u.includes('/status-changes'))).toBe(false)
    // 기기 사진도 새 사진으로 바뀜
    await waitFor(async () => {
      const { listPhotos } = await import('@/services/device/photoStore')
      const rec = (await listPhotos('tester-b', 7)).find((p) => p.containerId === 1)
      expect(rec?.savedAt).not.toBe('2027-02-01T00:00:00Z')
    })
  }, 20_000)

  it('이 기기에 사진이 없고 반 사진 번호만 있으면(다른 기기) 서버 사진(P34)을 받아 보여 줌', async () => {
    today = eatenPlan()
    renderPlan()
    fireEvent.click(await screen.findByRole('button', { name: /^2번째 통.*상태 고치기/ }))
    await waitFor(() => expect(urls.some((u) => u.endsWith('/challenges/31/photos/600'))).toBe(true))
    expect(await screen.findByRole('button', { name: '2번째 통 사진 바꾸기' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /사진 빼기/ })).toBeNull()
  })

  it('반 사진이 아직 없으면 "반에 사진 올리기"', async () => {
    const p = eatenPlan()
    p.plan!.containers[1] = { ...p.plan!.containers[1], challengePhotoId: null }
    today = p
    renderPlan()
    fireEvent.click(await screen.findByRole('button', { name: /^2번째 통.*상태 고치기/ }))
    expect(await screen.findByRole('button', { name: '2번째 통 반에 사진 올리기' })).toBeTruthy()
  })
})
