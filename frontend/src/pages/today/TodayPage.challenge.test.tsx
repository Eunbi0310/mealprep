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
import TodayPage from './TodayPage'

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

function challengePlan(photoRequired: boolean): TodayResponse {
  return {
    status: 'IN_PROGRESS',
    planId: 7,
    returnContainers: [],
    appNotices: [],
    challengeId: photoRequired ? 31 : null,
    challengePhotoRequired: photoRequired,
    progress: { madeCount: 3, eatenCount: 0, remainingCount: 3 },
    todayContainer: { containerId: 1, mealDayOrder: 1, status: 'UNDECIDED', menu: null },
    plan: {
      planId: 7,
      status: 'IN_PROGRESS',
      mealDates: [t, addDays(t, 1)],
      myMenus: [],
      containers: [
        { containerId: 1, mealDayOrder: 1, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
        { containerId: 2, mealDayOrder: 2, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
        { containerId: 3, mealDayOrder: 2, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
      ],
    },
  } as TodayResponse
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let urls: Array<{ url: string; method: string }>
let today: TodayResponse
let myChallenges: unknown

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
  resetPhotoSync()
  window.__runtime_config__ = { PREP_HOST: 'http://prep.test', RECIPE_HOST: 'http://recipe.test', AUTH_MODE: 'dev', DEV_USER_SUB: 'tester-b', APP_VERSION: '0.1.0' }
  urls = []
  today = challengePlan(true)
  myChallenges = { challenges: [] }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      urls.push({ url, method: init.method ?? 'GET' })
      if (url.endsWith('/api/prep/today')) return json(200, today)
      if (url.endsWith('/api/prep/plan-guide')) return json(200, { ranges: { mealDays: { min: 1, max: 14 }, containerCount: { min: 1, max: 28 } } })
      if (url.endsWith('/api/prep/challenges') && (init.method ?? 'GET') === 'GET') return json(200, myChallenges)
      if (url.includes('/eaten-photo'))
        return json(200, { container: { containerId: 1, mealDayOrder: 1, status: 'EATEN' }, progress: { madeCount: 3, eatenCount: 1, remainingCount: 2 }, lateCheck: false, alreadyApplied: false, photoId: 9001 })
      if (url.includes('/status-changes'))
        return json(200, { container: { containerId: 1, mealDayOrder: 1, status: 'NOT_EATEN' }, progress: { madeCount: 3, eatenCount: 0, remainingCount: 2 }, lateCheck: false, alreadyApplied: false })
      return json(404, { code: 'PLAN_NOT_FOUND', message: '없음', details: [], context: null })
    }),
  )
})

afterEach(() => {
  cleanup()
  delete window.__runtime_config__
})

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

describe('10 오늘 - 챌린지 판', () => {
  it('"먹음"을 누르면 바로 남기지 않고 먹음 사진 아래 창이 열림 (보낼 목록에 안 들어감)', async () => {
    renderToday()
    fireEvent.click(await screen.findByRole('button', { name: /먹음으로 남기기/ }))
    expect(await screen.findByText('1번째 통 먹음 사진')).toBeTruthy()
    await new Promise((r) => setTimeout(r, 100))
    expect(urls.some((u) => u.url.includes('/status-changes'))).toBe(false)
    expect(urls.some((u) => u.url.includes('/eaten-photo'))).toBe(false)
  })

  it('사진을 고르고 남기면 PUT eaten-photo 뒤 화면이 다음 통으로 바뀜', async () => {
    renderToday()
    fireEvent.click(await screen.findByRole('button', { name: /먹음으로 남기기/ }))
    fireEvent.click(await screen.findByRole('button', { name: '사진 고르기' }))
    await screen.findByRole('button', { name: '다른 사진 고르기' })
    fireEvent.click(screen.getByRole('button', { name: '먹음으로 남기기' }))
    expect(await screen.findByText('오늘의 통 · 2번째 통')).toBeTruthy()
    expect(urls.filter((u) => u.url.includes('/eaten-photo'))).toHaveLength(1)
    expect(urls.filter((u) => u.method === 'PUT')[0].url).toBe('http://prep.test/api/prep/plans/7/containers/1/eaten-photo')
    // 기기 사진 저장·오늘 값 다시 읽기가 끝난 뒤 다음 시험으로 (남은 일이 다음 시험에 섞이지 않게)
    await new Promise((r) => setTimeout(r, 300))
    expect(urls.filter((u) => u.url.includes('/eaten-photo'))).toHaveLength(1)
  })

  it('못 먹음은 사진 없이 지금처럼 보낼 목록으로', async () => {
    renderToday()
    fireEvent.click(await screen.findByRole('button', { name: '1번째 통, 못 먹음' }))
    fireEvent.click(await screen.findByRole('button', { name: /못 먹었어요/ }))
    await waitFor(() => expect(urls.some((u) => u.url.includes('/status-changes'))).toBe(true))
    expect(urls.some((u) => u.url.includes('/eaten-photo'))).toBe(false)
  })

  it('챌린지 밖 판은 지금처럼 누르기 1번 (아래 창 없음)', async () => {
    today = challengePlan(false)
    renderToday()
    fireEvent.click(await screen.findByRole('button', { name: /먹음으로 남기기/ }))
    expect(await screen.findByText('오늘의 통 · 2번째 통')).toBeTruthy()
    expect(screen.queryByText('1번째 통 먹음 사진')).toBeNull()
    await waitFor(() => expect(urls.some((u) => u.url.includes('/status-changes'))).toBe(true))
  })
})

describe('10 오늘 - 우리 반 카드', () => {
  it('참여 중이 아니면 만들기 · 초대 번호 넣기 입구', async () => {
    renderToday()
    expect(await screen.findByRole('link', { name: '챌린지 만들기' })).toBeTruthy()
    expect(screen.getByRole('link', { name: '초대 번호 넣기' })).toBeTruthy()
  })

  it('참여 중이면 반 화면으로 가는 줄', async () => {
    myChallenges = { challenges: [{ challengeId: 31, name: '우리 반 7일 완주 챌린지', inviteCode: 'K7M2QX', hostNickname: 'a', startDate: t, endDate: addDays(t, 6), days: 7, joined: true, participantCount: 3, periodStatus: 'IN_PERIOD' }] }
    renderToday()
    const link = await screen.findByRole('link', { name: /우리 반 7일 완주 챌린지/ })
    expect(link.getAttribute('href')).toBe('/challenge/31')
    expect(screen.queryByRole('link', { name: '챌린지 만들기' })).toBeNull()
  })

  it('우리 반 조회가 실패해도 끼니 체크 화면은 그대로 (카드만 없음)', async () => {
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).endsWith('/api/prep/challenges')) return json(500, { code: 'INTERNAL_ERROR', message: 'x', details: [], context: null })
      if (String(url).endsWith('/api/prep/today')) return json(200, today)
      return json(404, { code: 'PLAN_NOT_FOUND', message: '없음', details: [], context: null })
    })
    renderToday()
    expect(await screen.findByText('오늘의 통 · 1번째 통')).toBeTruthy()
    await new Promise((r) => setTimeout(r, 200))
    expect(screen.queryByRole('link', { name: '챌린지 만들기' })).toBeNull()
  })
})

describe('H-1 10 오늘 - 연결된 판의 반 사진 올리기', () => {
  const linkedWithEaten = () => {
    const base = challengePlan(true)
    base.plan!.containers = [
      { containerId: 1, mealDayOrder: 1, status: 'EATEN', checkedDate: t, challengePhotoId: null, menu: null },
      { containerId: 2, mealDayOrder: 1, status: 'EATEN', checkedDate: t, challengePhotoId: null, menu: null },
      { containerId: 3, mealDayOrder: 2, status: 'EATEN', checkedDate: t, challengePhotoId: 500, menu: null },
      { containerId: 4, mealDayOrder: 2, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null },
    ]
    base.todayContainer = { containerId: 4, mealDayOrder: 2, status: 'UNDECIDED', menu: null }
    return base
  }

  it('이 기기에 사진이 있는 먹음 통은 자동으로 올리고, 사진 없는 통은 "반에 사진 올리기" 단추로 올림', async () => {
    resetPhotoSync()
    today = linkedWithEaten()
    await savePhoto({ key: photoKey('tester-b', 7, 1), sub: 'tester-b', planId: 7, containerId: 1, blob: new Blob(['p']), width: 1, height: 1, savedAt: '2027-02-01T00:00:00Z' })
    await savePhoto({ key: photoKey('tester-a', 7, 2), sub: 'tester-a', planId: 7, containerId: 2, blob: new Blob(['other']), width: 1, height: 1, savedAt: '2027-02-01T00:00:00Z' })
    renderToday()
    // 1번 통: 자동 올림. 2번 통: 다른 회원 사진만 있으므로 올리지 않고 단추로 남음
    await waitFor(() => expect(urls.filter((u) => u.url.includes('/eaten-photo'))).toHaveLength(1))
    expect(urls.find((u) => u.url.includes('/eaten-photo'))?.url).toBe('http://prep.test/api/prep/plans/7/containers/1/eaten-photo')
    const button = await screen.findByRole('button', { name: /2번째 통.*반에 사진 올리기/ })
    expect(screen.queryByRole('button', { name: /3번째 통.*반에 사진 올리기/ })).toBeNull()
    fireEvent.click(button)
    fireEvent.click(await screen.findByRole('button', { name: '사진 고르기' }))
    await screen.findByRole('button', { name: '다른 사진 고르기' })
    fireEvent.click(screen.getByRole('button', { name: '반에 올리기' }))
    await waitFor(() => expect(urls.filter((u) => u.url.includes('/eaten-photo'))).toHaveLength(2))
    expect(urls.filter((u) => u.url.includes('/eaten-photo'))[1].url).toBe('http://prep.test/api/prep/plans/7/containers/2/eaten-photo')
    // 먹음을 다시 얹지 않음: 오늘의 통은 그대로 4번째
    expect(screen.getByText('오늘의 통 · 4번째 통')).toBeTruthy()
  }, 20_000)

  it('서버가 4xx로 거절한 통은 자동 재시도를 멈추고 "반에 사진 올리기" 줄에 나옴', async () => {
    today = linkedWithEaten()
    await savePhoto({ key: photoKey('tester-b', 7, 1), sub: 'tester-b', planId: 7, containerId: 1, blob: new Blob(['bad']), width: 1, height: 1, savedAt: '2027-02-01T00:00:00Z' })
    const base = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).includes('/containers/1/eaten-photo')) {
        urls.push({ url: String(url), method: init?.method ?? 'GET' })
        return json(422, { code: 'PHOTO_INVALID', message: '사진을 읽을 수 없어요', details: [], context: null })
      }
      return base(url, init)
    })
    renderToday()
    expect(await screen.findByRole('button', { name: /^1번째 통.*반에 사진 올리기$/ })).toBeTruthy()
    await new Promise((r) => setTimeout(r, 300))
    expect(urls.filter((u) => u.url.includes('/containers/1/eaten-photo'))).toHaveLength(1)
  }, 20_000)

  it('챌린지에 연결되지 않은 판에서는 올리지도, 단추도 없음', async () => {
    resetPhotoSync()
    today = { ...linkedWithEaten(), challengeId: null, challengePhotoRequired: false }
    await savePhoto({ key: photoKey('tester-b', 7, 1), sub: 'tester-b', planId: 7, containerId: 1, blob: new Blob(['p']), width: 1, height: 1, savedAt: '2027-02-01T00:00:00Z' })
    renderToday()
    await screen.findByText('오늘의 통 · 4번째 통')
    await new Promise((r) => setTimeout(r, 200))
    expect(urls.some((u) => u.url.includes('/eaten-photo'))).toBe(false)
    expect(screen.queryByRole('button', { name: /반에 사진 올리기/ })).toBeNull()
  })
})
