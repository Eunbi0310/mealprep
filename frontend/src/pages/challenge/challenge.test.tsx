import 'fake-indexeddb/auto'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configure } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import { createQueryClient } from '@/store'
import { loadInviteCode } from '@/services/device/inviteCode'
import { todayKst } from '@/utils/kstDate'
import ChallengeBoardPage from './ChallengeBoardPage'
import ChallengeJoinPage from './ChallengeJoinPage'
import ChallengeNewPage from './ChallengeNewPage'

// 병렬 실행으로 느려져도 흔들리지 않게 기다림 값을 넉넉히 (기본 1초)
configure({ asyncUtilTimeout: 5000 })

const summary = {
  challengeId: 31,
  name: '우리 반 7일 완주 챌린지',
  inviteCode: 'K7M2QX',
  hostNickname: '도시락왕',
  startDate: '2027-02-01',
  endDate: '2027-02-07',
  days: 7,
  joined: true,
  participantCount: 3,
}

const board = {
  challenge: summary,
  periodStatus: 'IN_PERIOD',
  myPlan: { madeCount: 5, eatenCount: 3 },
  participants: [
    { participationId: 501, profile: { avatarKey: 'p-face1', photoId: null }, nickname: '밥심', isMe: false, madeCount: 5, eatenCount: 5, completionRate: 1, rank: 1, planStatus: 'IN_PROGRESS', completed: null, photoCount: 5 },
    { participationId: 500, profile: { avatarKey: null, photoId: null }, nickname: '도시락왕', isMe: true, madeCount: 5, eatenCount: 3, completionRate: 0.6, rank: 2, planStatus: 'IN_PROGRESS', completed: null, photoCount: 3 },
    { participationId: 502, profile: { avatarKey: null, photoId: null }, nickname: '새내기', isMe: false, madeCount: 0, eatenCount: 0, completionRate: null, rank: null, planStatus: 'NOT_STARTED', completed: null, photoCount: 0 },
  ],
}

const calendarBody = {
  challengeId: 31,
  startDate: '2027-02-01',
  endDate: '2027-02-07',
  participants: [
    { participationId: 500, nickname: '도시락왕', isMe: true, profile: { avatarKey: null, photoId: null } },
    { participationId: 501, nickname: '밥심', isMe: false, profile: { avatarKey: 'p-face1', photoId: null } },
    { participationId: 502, nickname: '새내기', isMe: false, profile: { avatarKey: null, photoId: null } },
    { participationId: 503, nickname: '넷째', isMe: false, profile: { avatarKey: null, photoId: null } },
  ],
  days: [
    {
      date: '2027-02-01',
      eatenCount: 4,
      people: [
        { participationId: 501, meals: [{ menuName: '두부조림', menuImageKey: 'm-dubu', photoId: null }] },
        { participationId: 500, meals: [{ menuName: null, menuImageKey: null, photoId: null }] },
        { participationId: 502, meals: [{ menuName: '제육볶음', menuImageKey: null, photoId: null }] },
        { participationId: 503, meals: [{ menuName: '감자조림', menuImageKey: null, photoId: null }] },
      ],
    },
  ],
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeAll(() => {
  // jsdom에는 dialog.showModal이 없음 → open 속성만 붙임 (PlanNew.test와 같음)
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

let calls: Array<{ url: string; method: string; key: string | null; auth: string | null; body: unknown }>
let responder: (url: string, method: string) => Response | null

beforeEach(() => {
  window.__runtime_config__ = { PREP_HOST: 'http://prep.test', RECIPE_HOST: 'http://recipe.test', AUTH_MODE: 'dev', DEV_USER_SUB: 'tester-b', APP_VERSION: '0.1.0' }
  calls = []
  responder = () => null
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ url, method, key: new Headers(init?.headers).get('Idempotency-Key'), auth: new Headers(init?.headers).get('Authorization'), body: init?.body ? JSON.parse(String(init.body)) : null })
      const custom = responder(url, method)
      if (custom) return custom
      return json(404, { code: 'CHALLENGE_NOT_FOUND', message: '없음', details: [], context: null })
    }),
  )
})

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  delete window.__runtime_config__
  delete window.dataLayer
})

/** 행동 이벤트 켜기 · 넣은 이벤트 보기 */
const analyticsOn = () => {
  window.__runtime_config__ = { ...window.__runtime_config__, GTM_ID: 'GTM-TEST1' }
  window.dataLayer = []
}
const sent = () => (window.dataLayer ?? []).filter((x) => (x as { event?: string }).event)

function renderAt(path: string, route: string, element: React.ReactElement) {
  const router = createMemoryRouter(
    [
      { path: route, element },
      { path: '/today', element: <p>오늘 화면</p> },
      { path: '/challenge/:challengeId', element: <p>반 화면 도착</p> },
    ],
    { initialEntries: [path] },
  )
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <FeedbackProvider>
        <RouterProvider router={router} />
      </FeedbackProvider>
    </QueryClientProvider>,
  )
}

describe('27 반 화면', () => {
  it('참여자 닉네임·먹은 통·완료율·순위를 모두 보임 (몇 명이든, 순위 없는 사람은 맨 아래)', async () => {
    responder = (url) => {
      if (url.endsWith('/api/prep/challenges/31/progress')) return json(200, board)
      if (url.includes('/challenges/31/photos')) return json(200, { photos: [], nextCursor: null })
      return null
    }
    renderAt('/challenge/31', '/challenge/:challengeId', <ChallengeBoardPage />)
    expect(await screen.findByText('우리 반 7일 완주 챌린지')).toBeTruthy()
    const items = (await screen.findAllByRole('listitem')).filter((li) => li.classList.contains('participant'))
    expect(items).toHaveLength(3)
    expect(items[0].textContent).toContain('1위 밥심, 5통 중 5통 먹음, 100%, 사진 5장')
    expect(items[1].textContent).toContain('2위 도시락왕, 나')
    expect(items[2].textContent).toContain('새내기')
    expect(items[2].textContent).toContain('아직 만든 통이 없어요')
    expect(screen.getByText('3명')).toBeTruthy()
    expect(await screen.findByText(/아직 올라온 사진이 없어요/)).toBeTruthy()
  })

  it('사진 모음: 사진은 Authorization 머리글로 받아 그림 (P34)', async () => {
    const photo = { photoId: 9001, participationId: 501, profile: { avatarKey: null, photoId: null }, menuImageKey: null, nickname: '밥심', isMe: false, mealDayOrder: 2, menuName: '닭가슴살 볶음밥', uploadedAt: '2027-02-02T12:31:05+09:00' }
    responder = (url) => {
      if (url.endsWith('/progress')) return json(200, board)
      if (url.includes('/photos/9001')) return new Response('x', { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
      if (url.includes('/photos')) return json(200, { photos: [photo], nextCursor: 9001 })
      return null
    }
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }))
    renderAt('/challenge/31', '/challenge/:challengeId', <ChallengeBoardPage />)
    expect(await screen.findByRole('button', { name: /밥심님이 남긴 사진.*크게 보기/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: '사진 더 보기' })).toBeTruthy()
    expect(calls.find((c) => c.url.endsWith('/challenges/31/photos/9001'))?.auth).toMatch(/^Bearer /)
  })

  it('달력: 먹은 날에 얼굴 3개 + 나머지 숫자, 날을 누르면 사람별 메뉴 이름이 아래 창에 (P39)', async () => {
    responder = (url) => {
      if (url.endsWith('/progress')) return json(200, board)
      if (url.endsWith('/challenges/31/calendar')) return json(200, calendarBody)
      if (url.includes('/photos')) return json(200, { photos: [], nextCursor: null })
      return null
    }
    renderAt('/challenge/31', '/challenge/:challengeId', <ChallengeBoardPage />)
    const day = await screen.findByRole('button', { name: /밥심·도시락왕·새내기 외 1명님이 4통 먹음, 눌러서 보기/ })
    expect(day.querySelectorAll('.profile-avatar')).toHaveLength(3)
    expect(day.textContent).toContain('+1')
    fireEvent.click(day)
    expect(await screen.findByText('두부조림')).toBeTruthy()
    expect(screen.getByText('메뉴 이름 없이 먹음')).toBeTruthy()
    expect(screen.getByText('4명이 4통 먹었어요')).toBeTruthy()
  })

  it('달력을 못 불러와도 반 화면 나머지는 그대로 (다시 불러오기 단추)', async () => {
    responder = (url) => {
      if (url.endsWith('/progress')) return json(200, board)
      if (url.endsWith('/calendar')) return json(500, { code: 'INTERNAL_ERROR', message: 'x', details: [], context: null })
      if (url.includes('/photos')) return json(200, { photos: [], nextCursor: null })
      return null
    }
    renderAt('/challenge/31', '/challenge/:challengeId', <ChallengeBoardPage />)
    expect(await screen.findByRole('button', { name: '달력 다시 불러오기' })).toBeTruthy()
    expect(screen.getByText('순위')).toBeTruthy()
  })

  it('참여자가 아니면(404) 참여 안내를 보임', async () => {
    responder = () => json(404, { code: 'PARTICIPATION_NOT_FOUND', message: '참여 중인 반이 아니에요', details: [], context: null })
    renderAt('/challenge/31', '/challenge/:challengeId', <ChallengeBoardPage />)
    expect(await screen.findByText('이 반에 참여하고 있지 않아요')).toBeTruthy()
  })

  it('서버 오류는 반 화면 안에서만 "잠시 뒤 다시"', async () => {
    responder = () => json(500, { code: 'INTERNAL_ERROR', message: 'x', details: [], context: null })
    renderAt('/challenge/31', '/challenge/:challengeId', <ChallengeBoardPage />)
    expect(await screen.findByText('반 화면을 불러오지 못했어요')).toBeTruthy()
    expect(screen.getByText(/끼니 체크에는 영향이 없어요/)).toBeTruthy()
  })

  it('그만두기: 확인 한 번 뒤 DELETE, 오늘 화면으로', async () => {
    responder = (url, method) => {
      if (method === 'DELETE') return json(200, { challengeId: 31, quit: true, myPlan: { madeCount: 5, eatenCount: 3 } })
      if (url.endsWith('/progress')) return json(200, board)
      if (url.includes('/photos')) return json(200, { photos: [], nextCursor: null })
      return null
    }
    renderAt('/challenge/31', '/challenge/:challengeId', <ChallengeBoardPage />)
    fireEvent.click(await screen.findByRole('button', { name: '챌린지 그만두기' }))
    fireEvent.click(await screen.findByRole('button', { name: '그만두기' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/challenges/31/participants/me'))).toBe(true))
    expect(await screen.findByText('오늘 화면')).toBeTruthy()
  })
})

describe('26 초대 번호 넣기', () => {
  it('?code= 링크로 열면 번호가 채워져 바로 찾고, 참여하면 반 화면으로 감', async () => {
    responder = (url, method) => {
      if (url.endsWith('/challenge-invites/K7M2QX')) return json(200, { ...summary, joined: false })
      if (method === 'POST' && url.endsWith('/challenges/31/participants')) return json(201, { challengeId: 31, countsFromNextPlan: true, alreadyApplied: false })
      return null
    }
    renderAt('/challenge/join?code=k7m-2qx', '/challenge/join', <ChallengeJoinPage />)
    expect(await screen.findByText('우리 반 7일 완주 챌린지')).toBeTruthy()
    expect((screen.getByLabelText('초대 번호') as HTMLInputElement).value).toBe('K7M2QX')
    expect(screen.getByTestId('join-visibility-note').textContent).toBe('참여하면 챌린지 판의 먹은 날·메뉴 이름·사진이 같은 반에 보여요')
    fireEvent.click(screen.getByRole('button', { name: '참여하기' }))
    expect(await screen.findByText('반 화면 도착')).toBeTruthy()
    const post = calls.find((c) => c.method === 'POST')
    expect(post?.key).toMatch(/^[A-Za-z0-9-]{8,64}$/)
  })

  it('주소에 번호가 없어도 이 탭에 둔 번호로 채워져 찾고, 참여하면 지움. 이벤트에는 번호 · 이름이 없음', async () => {
    analyticsOn()
    sessionStorage.setItem('mealprep.inviteCode', 'k7m-2qx')
    responder = (url, method) => {
      if (url.endsWith('/challenge-invites/K7M2QX')) return json(200, { ...summary, joined: false })
      if (method === 'POST') return json(201, { challengeId: 31, countsFromNextPlan: true, alreadyApplied: false })
      return null
    }
    renderAt('/challenge/join', '/challenge/join', <ChallengeJoinPage />)
    fireEvent.click(await screen.findByRole('button', { name: '참여하기' }))
    expect(await screen.findByText('반 화면 도착')).toBeTruthy()
    expect(loadInviteCode()).toBe('')
    expect(sent()).toEqual([{ event: 'challenge_join', event_params: { site: 'app' } }])
  })

  it('손으로 넣어 찾은 번호도 가입 · 로그인하고 돌아오거나 새로고침하면 남아 있음', async () => {
    responder = (url) => (url.endsWith('/challenge-invites/K7M2QX') ? json(200, { ...summary, joined: false }) : null)
    renderAt('/challenge/join', '/challenge/join', <ChallengeJoinPage />)
    fireEvent.change(screen.getByLabelText('초대 번호'), { target: { value: 'k7m2qx' } })
    fireEvent.click(screen.getByRole('button', { name: '찾기' }))
    expect(await screen.findByRole('button', { name: '참여하기' })).toBeTruthy()
    cleanup()
    renderAt('/challenge/join', '/challenge/join', <ChallengeJoinPage />)
    expect((screen.getByLabelText('초대 번호') as HTMLInputElement).value).toBe('K7M2QX')
    expect(await screen.findByRole('button', { name: '참여하기' })).toBeTruthy()
  })

  it('없는 번호는 서버 문구를 그대로 보임', async () => {
    responder = () => json(404, { code: 'CHALLENGE_NOT_FOUND', message: '반 안내를 다시 확인해 주세요', details: [], context: null })
    renderAt('/challenge/join', '/challenge/join', <ChallengeJoinPage />)
    fireEvent.change(screen.getByLabelText('초대 번호'), { target: { value: 'zzzzzz' } })
    fireEvent.click(screen.getByRole('button', { name: '찾기' }))
    expect(await screen.findByText('반 안내를 다시 확인해 주세요')).toBeTruthy()
  })

  it('번호가 6자 미만이면 찾기 단추가 눌리지 않음', () => {
    renderAt('/challenge/join', '/challenge/join', <ChallengeJoinPage />)
    fireEvent.change(screen.getByLabelText('초대 번호'), { target: { value: 'AB12' } })
    expect((screen.getByRole('button', { name: '찾기' }) as HTMLButtonElement).disabled).toBe(true)
    expect(calls).toHaveLength(0)
  })

  it('체험판 403이면 가입하면 기록이 이어진다고 안내하고 가입 화면으로 가는 길을 줌', async () => {
    responder = (url, method) => {
      if (method === 'POST') return json(403, { code: 'MEMBER_ACCOUNT_REQUIRED', message: '회원만', details: [], context: null })
      if (url.includes('/challenge-invites/')) return json(200, { ...summary, joined: false })
      return null
    }
    renderAt('/challenge/join?code=K7M2QX', '/challenge/join', <ChallengeJoinPage />)
    fireEvent.click(await screen.findByRole('button', { name: '참여하기' }))
    expect(await screen.findByText('회원가입하면 지금 기록이 그대로 이어져요.')).toBeTruthy()
    expect(screen.getByRole('link', { name: '회원가입하기' }).getAttribute('href')).toBe('/signup')
  })

  it('다른 반에 참여 중이면(409) 그 반으로 가는 길', async () => {
    responder = (url, method) => {
      if (method === 'POST') return json(409, { code: 'CHALLENGE_ALREADY_JOINED', message: '이미 참여 중인 반이 있어요', details: [], context: { challengeId: 30 } })
      if (url.includes('/challenge-invites/')) return json(200, { ...summary, joined: false })
      return null
    }
    renderAt('/challenge/join?code=K7M2QX', '/challenge/join', <ChallengeJoinPage />)
    fireEvent.click(await screen.findByRole('button', { name: '참여하기' }))
    expect(await screen.findByText('이미 참여 중인 반이 있어요')).toBeTruthy()
    expect(screen.getByRole('link', { name: '참여 중인 반 보기' }).getAttribute('href')).toBe('/challenge/30')
  })
})

describe('25 챌린지 만들기', () => {
  it('기본값 오늘 · 7일로 만들면 초대 번호가 보이고 반 화면으로 갈 수 있음', async () => {
    responder = (_url, method) => (method === 'POST' ? json(201, { challenge: summary, countsFromNextPlan: false, alreadyApplied: false }) : null)
    renderAt('/challenge/new', '/challenge/new', <ChallengeNewPage />)
    fireEvent.click(screen.getByRole('button', { name: '챌린지 만들기' }))
    expect(await screen.findByText('챌린지를 만들었어요')).toBeTruthy()
    expect(screen.getByText('K7M 2QX')).toBeTruthy()
    const post = calls.find((c) => c.method === 'POST')
    expect(post?.url).toBe('http://prep.test/api/prep/challenges')
    expect(post?.body).toEqual({ startDate: todayKst(), days: 7, name: null })
    fireEvent.click(screen.getByRole('button', { name: '반 화면 보기' }))
    expect(await screen.findByText('반 화면 도착')).toBeTruthy()
  })

  it('반 이름을 적으면 앞뒤 빈칸을 뺀 이름으로 보내고, 만든 뒤 그 이름이 보임. 이벤트에는 일수만', async () => {
    analyticsOn()
    responder = (_url, method) => (method === 'POST' ? json(201, { challenge: { ...summary, name: '수요일 도시락반' }, countsFromNextPlan: false, alreadyApplied: false }) : null)
    renderAt('/challenge/new', '/challenge/new', <ChallengeNewPage />)
    fireEvent.change(screen.getByLabelText(/반 이름/), { target: { value: '  수요일 도시락반 ' } })
    fireEvent.click(screen.getByRole('button', { name: '챌린지 만들기' }))
    expect(await screen.findByText(/수요일 도시락반 · /)).toBeTruthy()
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ startDate: todayKst(), days: 7, name: '수요일 도시락반' })
    expect(sent()).toEqual([{ event: 'challenge_create', event_params: { days: 7, site: 'app' } }])
  })

  it('반 이름이 40자를 넘으면 만들기가 눌리지 않고, 40자는 괜찮음', () => {
    renderAt('/challenge/new', '/challenge/new', <ChallengeNewPage />)
    const input = screen.getByLabelText(/반 이름/)
    fireEvent.change(input, { target: { value: '가'.repeat(41) } })
    expect((screen.getByRole('button', { name: '챌린지 만들기' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('40자까지 적을 수 있어요')).toBeTruthy()
    fireEvent.change(input, { target: { value: '가'.repeat(40) } })
    expect((screen.getByRole('button', { name: '챌린지 만들기' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('시작일이 범위 밖이면 만들기가 눌리지 않음', () => {
    renderAt('/challenge/new', '/challenge/new', <ChallengeNewPage />)
    fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2000-01-01' } })
    expect((screen.getByRole('button', { name: '챌린지 만들기' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/30일 안의 날짜/)).toBeTruthy()
  })

  it('체험판 403이면 가입 안내', async () => {
    responder = () => json(403, { code: 'MEMBER_ACCOUNT_REQUIRED', message: '회원만', details: [], context: null })
    renderAt('/challenge/new', '/challenge/new', <ChallengeNewPage />)
    fireEvent.click(screen.getByRole('button', { name: '챌린지 만들기' }))
    expect(await screen.findByText('회원가입하면 지금 기록이 그대로 이어져요.')).toBeTruthy()
  })
})

const RUNNING = '지금 하고 있는 판도 반에 보여요. 이미 먹은 통·메뉴 이름·찍어 둔 사진이 함께 올라가요'
const runningToday = { status: 'IN_PROGRESS', planId: 7, plan: { planId: 7, status: 'IN_PROGRESS', mealDates: ['2027-02-01'], containers: [], myMenus: [] }, challengeId: null, challengePhotoRequired: false, challengeBound: false, returnContainers: [], appNotices: [] }

describe('H-1 진행 중 판 안내 (만들기 · 참여)', () => {
  it('만들기: 진행 중 판이 있으면 누르기 전에 안내, 연결됐으면(countsFromNextPlan=false) 바로 보인다는 문구', async () => {
    responder = (url, method) => {
      if (url.endsWith('/api/prep/today')) return json(200, runningToday)
      if (method === 'POST') return json(201, { challenge: summary, countsFromNextPlan: false, alreadyApplied: false })
      return null
    }
    renderAt('/challenge/new', '/challenge/new', <ChallengeNewPage />)
    expect(await screen.findByText(RUNNING)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '챌린지 만들기' }))
    expect((await screen.findByTestId('linked-result')).textContent).toBe('하고 있던 판도 바로 반에 보여요')
    // 만든 뒤 오늘 값을 다시 읽음 (연결된 판 사진 올리기를 시작하게)
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith('/api/prep/today')).length).toBeGreaterThanOrEqual(2))
  })

  it('만들기: 겹치지 않으면(countsFromNextPlan=true) 다음 판부터라는 문구', async () => {
    responder = (url, method) => (method === 'POST' ? json(201, { challenge: summary, countsFromNextPlan: true, alreadyApplied: false }) : url.endsWith('/api/prep/today') ? json(200, runningToday) : null)
    renderAt('/challenge/new', '/challenge/new', <ChallengeNewPage />)
    fireEvent.click(screen.getByRole('button', { name: '챌린지 만들기' }))
    expect((await screen.findByTestId('linked-result')).textContent).toBe('다음에 시작하는 판부터 세요')
  })

  it('만들기: 진행 중 판이 없으면 안내를 보이지 않음', async () => {
    responder = (url) => (url.endsWith('/api/prep/today') ? json(200, { ...runningToday, status: 'NO_PLAN', plan: null, planId: null }) : null)
    renderAt('/challenge/new', '/challenge/new', <ChallengeNewPage />)
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/api/prep/today'))).toBe(true))
    expect(screen.queryByText(RUNNING)).toBeNull()
  })

  it('참여: 진행 중 판이 있으면 참여하기 위에 안내', async () => {
    responder = (url) => {
      if (url.endsWith('/api/prep/today')) return json(200, runningToday)
      if (url.includes('/challenge-invites/')) return json(200, { ...summary, joined: false })
      return null
    }
    renderAt('/challenge/join?code=K7M2QX', '/challenge/join', <ChallengeJoinPage />)
    expect(await screen.findByText(RUNNING)).toBeTruthy()
  })
})
