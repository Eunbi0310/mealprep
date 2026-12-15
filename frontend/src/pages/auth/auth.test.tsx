import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import { nextPathOf } from '@/domain/auth/afterAuth'
import MePage from '@/pages/me/MePage'
import PrivacyPage from '@/pages/privacy/PrivacyPage'
import StartPage from '@/pages/start/StartPage'
import { PATHS } from '@/router/screens'
import { hasLoginSession } from '@/services/auth/login'
import { resetTokenSessionForTest, setSessionFromResponse } from '@/services/auth/tokenSession'
import { closeDeviceDb } from '@/services/device/db'
import { createQueryClient } from '@/store'
import LoginPage from './LoginPage'
import SignupPage from './SignupPage'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const err = (status: number, code: string, message: string, context: unknown = null) => json(status, { code, message, details: [], context })
const tokenRes = (accountType: 'MEMBER' | 'TRIAL', status = 200) =>
  json(status, {
    accessToken: 'e30.eyJzdWIiOiJ0ZXN0ZXItYSJ9.sig',
    tokenType: 'Bearer',
    expiresIn: 1800,
    account: accountType === 'MEMBER' ? { accountType, loginId: 'bab_sim01', nickname: '밥심' } : { accountType, loginId: null, nickname: null },
  })

let calls: Array<{ method: string; url: string; key: string | null; body: Record<string, unknown> | null }>
let responder: (url: string, method: string) => Response | null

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
  window.localStorage.clear()
  window.__runtime_config__ = {
    PREP_HOST: 'http://prep.test',
    RECIPE_HOST: 'http://recipe.test',
    AUTH_MODE: 'token',
    DEV_USER_SUB: '',
    APP_VERSION: '0.1.0',
    PRIVACY_POLICY_VERSION: '2026-12-15',
  }
  calls = []
  responder = () => null
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      calls.push({ method, url, key: new Headers(init.headers).get('Idempotency-Key'), body: init.body ? JSON.parse(String(init.body)) : null })
      return responder(url, method) ?? err(404, 'NOT_FOUND', '없음')
    }),
  )
})

afterEach(async () => {
  cleanup()
  await new Promise((resolve) => setTimeout(resolve, 30)) // 화면을 닫은 뒤 늦게 끝나는 보낼 목록 비우기가 설정이 지워진 뒤 돌지 않게
  resetTokenSessionForTest()
  delete window.__runtime_config__
  delete window.dataLayer
  vi.unstubAllGlobals()
})

/** 행동 이벤트 켜기 · 넣은 이벤트 보기 */
const analyticsOn = () => {
  window.__runtime_config__ = { ...window.__runtime_config__, GTM_ID: 'GTM-TEST1' }
  window.dataLayer = []
}
const sent = () => (window.dataLayer ?? []).filter((x) => (x as { event?: string }).event)

function renderApp(path: string) {
  const router = createMemoryRouter(
    [
      { path: PATHS.start, element: <StartPage /> },
      { path: PATHS.signup, element: <SignupPage /> },
      { path: PATHS.login, element: <LoginPage /> },
      { path: PATHS.privacy, element: <PrivacyPage /> },
      { path: PATHS.me, element: <MePage /> },
      { path: PATHS.planDays, element: <p>02 화면</p> },
      { path: PATHS.today, element: <p>10 화면</p> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={createQueryClient()}>
      <FeedbackProvider>
        <RouterProvider router={router} />
      </FeedbackProvider>
    </QueryClientProvider>,
  )
  return router
}

const authCalls = () => calls.filter((c) => c.url.includes('/api/auth/'))
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('01 첫 화면 단추 3개 + 체험판 시작 (A03)', () => {
  it('회원가입 · 로그인 · 체험판으로 진행 세 단추, 14세·소셜 로그인 없음', async () => {
    renderApp(PATHS.start)
    expect(await screen.findByRole('link', { name: '회원가입' })).toBeTruthy()
    expect(screen.getByRole('link', { name: '로그인' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '체험판으로 진행' })).toBeTruthy()
    expect(screen.queryByText(/카카오|구글|Google|14세/)).toBeNull()
  })

  it('체험판: 처리방침에 동의해야 시작, 시작하면 A03(처리방침 판 번호)을 부르고 02로 (TC-106 앞부분)', async () => {
    responder = (url) => (url.endsWith('/api/auth/trial') ? tokenRes('TRIAL', 201) : null)
    const router = renderApp(PATHS.start)
    fireEvent.click(await screen.findByRole('button', { name: '체험판으로 진행' }))
    expect(await screen.findByText('로그아웃하거나 기록을 지우면 다시 들어올 수 없어요.')).toBeTruthy()
    const start = screen.getByRole('button', { name: '체험판 시작하기' })
    fireEvent.click(start)
    expect(authCalls()).toHaveLength(0)
    fireEvent.click(screen.getByLabelText('개인정보 처리방침에 동의해요 (필수)'))
    fireEvent.click(start)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.planDays))
    expect(authCalls()).toHaveLength(1)
    expect(authCalls()[0].body).toEqual({ privacyPolicyVersion: '2026-12-15' })
    expect(hasLoginSession()).toBe(true)
  })

  it('체험판 시작 연결 오류: 창 안에 쉬운 문구, 로그인 안 됨', async () => {
    responder = () => {
      throw new TypeError('Failed to fetch')
    }
    renderApp(PATHS.start)
    fireEvent.click(await screen.findByRole('button', { name: '체험판으로 진행' }))
    fireEvent.click(screen.getByLabelText('개인정보 처리방침에 동의해요 (필수)'))
    fireEvent.click(screen.getByRole('button', { name: '체험판 시작하기' }))
    expect(await screen.findByText('연결을 확인한 뒤 다시 눌러 주세요')).toBeTruthy()
    expect(hasLoginSession()).toBe(false)
  })

  it('이미 로그인 상태면 01을 건너뛰고 10 오늘', async () => {
    setSessionFromResponse(await tokenRes('MEMBER').json())
    const router = renderApp(PATHS.start)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
  })
})

describe('23 회원가입 (A01 · P28)', () => {
  const fill = (loginId = 'Bab_Sim01') => {
    type('아이디', loginId)
    type('비밀번호', 'dosirak2027')
    type('비밀번호 다시', 'dosirak2027')
    type('닉네임', '밥심')
    fireEvent.click(screen.getByLabelText('개인정보 처리방침에 동의해요 (필수)'))
  }

  it('14세 확인란 없음, 이메일 칸 없음 (TC-114)', () => {
    renderApp(PATHS.signup)
    expect(screen.queryByText(/14세/)).toBeNull()
    expect(screen.queryByLabelText(/이메일/)).toBeNull()
    expect(screen.getByLabelText('아이디')).toBeTruthy()
    expect(screen.getByLabelText('닉네임')).toBeTruthy()
  })

  it('규칙에 안 맞으면 서버를 부르지 않고 칸 밑에 쉬운 문구 (TC-103)', async () => {
    renderApp(PATHS.signup)
    type('아이디', 'abc')
    type('비밀번호', '1234567')
    type('비밀번호 다시', '1234567')
    type('닉네임', '밥')
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(await screen.findByText('아이디는 영문·숫자·밑줄(_) 4 ~ 20자로 적어 주세요')).toBeTruthy()
    expect(screen.getByText('비밀번호는 영문과 숫자를 함께 8 ~ 64자로 적어 주세요')).toBeTruthy()
    expect(screen.getByText('닉네임은 한글·영문·숫자 2 ~ 10자로 적어 주세요')).toBeTruthy()
    expect(screen.getByText('개인정보 처리방침에 동의해 주세요')).toBeTruthy()
    expect(authCalls()).toHaveLength(0)
  })

  it('비밀번호 다시가 다르면 그 칸에 오류', async () => {
    renderApp(PATHS.signup)
    fill()
    type('비밀번호 다시', 'dosirak2028')
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(await screen.findByText('비밀번호가 서로 달라요. 다시 확인해 주세요')).toBeTruthy()
    expect(authCalls()).toHaveLength(0)
  })

  it('이미 있는 아이디(409 LOGIN_ID_TAKEN)는 아이디 칸 밑에 서버 문구 (TC-102)', async () => {
    responder = (url) => (url.endsWith('/api/auth/signup') ? err(409, 'LOGIN_ID_TAKEN', '이미 쓰는 아이디예요. 다른 아이디를 적어 주세요') : null)
    renderApp(PATHS.signup)
    fill()
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(await screen.findByText('이미 쓰는 아이디예요. 다른 아이디를 적어 주세요')).toBeTruthy()
    expect(hasLoginSession()).toBe(false)
    expect(document.activeElement).toBe(screen.getByLabelText('아이디'))
  })

  it('가입 성공: A01에 아이디·비밀번호·닉네임·처리방침 판만 보내고 바로 로그인, 02로 (TC-101)', async () => {
    analyticsOn()
    responder = (url) => (url.endsWith('/api/auth/signup') ? tokenRes('MEMBER', 201) : null)
    const router = renderApp(PATHS.signup)
    fill()
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.planDays))
    expect(authCalls()[0].body).toEqual({ loginId: 'Bab_Sim01', password: 'dosirak2027', nickname: '밥심', privacyPolicyVersion: '2026-12-15' })
    expect(hasLoginSession()).toBe(true)
    // 이벤트는 방법만. 아이디 · 닉네임 · 회원 번호는 없음
    expect(sent()).toEqual([{ event: 'sign_up', event_params: { method: 'member', site: 'app' } }])
  })

  it('체험판 세션이면 A01이 아니라 P28 (멱등 키 포함), 성공하면 10으로 (TC-106)', async () => {
    setSessionFromResponse(await tokenRes('TRIAL').json())
    responder = (url) => (url.endsWith('/api/prep/members/me/account') ? json(200, { alreadyApplied: false, accountType: 'MEMBER', loginId: 'bab_sim01', nickname: '밥심' }) : null)
    const router = renderApp(PATHS.signup)
    expect(await screen.findByText('회원이 되어도 지금까지 기록이 그대로 이어져요.')).toBeTruthy()
    fill()
    fireEvent.click(screen.getByRole('button', { name: '회원으로 바꾸기' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
    expect(authCalls()).toHaveLength(0)
    const p28 = calls.find((c) => c.url.endsWith('/api/prep/members/me/account'))
    expect(p28?.method).toBe('POST')
    expect(p28?.key).toMatch(/^[A-Za-z0-9-]{8,64}$/)
    expect(p28?.body).toMatchObject({ loginId: 'Bab_Sim01', nickname: '밥심' })
  })

  it('이미 회원이면 가입 화면 대신 10으로', async () => {
    setSessionFromResponse(await tokenRes('MEMBER').json())
    const router = renderApp(PATHS.signup)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
  })
})

describe('24 로그인 (A02)', () => {
  const submit = (id = 'bab_sim01', pw = 'dosirak2027') => {
    type('아이디', id)
    type('비밀번호', pw)
    fireEvent.click(screen.getByRole('button', { name: '로그인' }))
  }

  it('빈칸이면 서버를 부르지 않음', async () => {
    renderApp(PATHS.login)
    fireEvent.click(screen.getByRole('button', { name: '로그인' }))
    expect(await screen.findByText('아이디를 적어 주세요')).toBeTruthy()
    expect(screen.getByText('비밀번호를 적어 주세요')).toBeTruthy()
    expect(authCalls()).toHaveLength(0)
  })

  it('틀리면(401) 서버 문구 그대로, 로그인 안 됨 (TC-104)', async () => {
    responder = (url) => (url.endsWith('/api/auth/login') ? err(401, 'INVALID_CREDENTIALS', '아이디 또는 비밀번호가 맞지 않아요') : null)
    renderApp(PATHS.login)
    submit()
    expect(await screen.findByText('아이디 또는 비밀번호가 맞지 않아요')).toBeTruthy()
    expect(hasLoginSession()).toBe(false)
  })

  it('여러 번 틀려 잠기면(429) 몇 분 뒤 다시 하라고 알림 (TC-105)', async () => {
    responder = (url) => (url.endsWith('/api/auth/login') ? err(429, 'LOGIN_LOCKED', '잠겼어요', { retryAfterSeconds: 540 }) : null)
    renderApp(PATHS.login)
    submit()
    expect(await screen.findByText('여러 번 틀려서 잠깐 잠겼어요. 9분 뒤 다시 해 주세요')).toBeTruthy()
  })

  it('성공: 지난 기록이 있는 계정은 10으로', async () => {
    responder = (url) => {
      if (url.endsWith('/api/auth/login')) return tokenRes('MEMBER')
      if (url.endsWith('/api/prep/today')) return json(200, { status: 'IN_PROGRESS', planId: 5, plan: null, lastPlanId: null, returnContainers: [], appNotices: [] })
      return null
    }
    const router = renderApp(PATHS.login)
    submit()
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
    expect(authCalls()[0].body).toEqual({ loginId: 'bab_sim01', password: 'dosirak2027' })
  })

  it('성공: 지난 기록 없는 새 계정(회원 줄만 있음)은 02로', async () => {
    responder = (url) => {
      if (url.endsWith('/api/auth/login')) return tokenRes('MEMBER')
      if (url.endsWith('/api/prep/today')) return json(200, { status: 'NO_PLAN', planId: null, plan: null, lastPlanId: null, nextPlanDate: null, returnContainers: [], appNotices: [] })
      return null
    }
    const router = renderApp(PATHS.login)
    submit()
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.planDays))
  })
})

describe('24 체험판에서 로그인 (H-5, TC-164 · TC-165)', () => {
  const todayOf = (status: string, planId: number | null) =>
    json(200, { status, planId, plan: null, lastPlanId: null, nextPlanDate: null, returnContainers: [], appNotices: [] })
  const fillLogin = () => {
    type('아이디', 'bab_sim01')
    type('비밀번호', 'dosirak2027')
    fireEvent.click(screen.getByRole('button', { name: '로그인' }))
  }
  const loginCalls = () => calls.filter((c) => c.url.endsWith('/api/auth/login'))

  it('기록이 있으면 계정이 맞는지 본 뒤 옮겨지지 않는다고 확인받고, 누르면 로그인', async () => {
    setSessionFromResponse(await tokenRes('TRIAL').json())
    responder = (url) => (url.endsWith('/login/check') ? new Response(null, { status: 204 }) : url.endsWith('/api/auth/login') ? tokenRes('MEMBER') : url.endsWith('/api/prep/today') ? todayOf('IN_PROGRESS', 5) : null)
    const router = renderApp(PATHS.login)
    expect(screen.getByText(/체험판에서 쓴 기록은 로그인하는 계정으로 옮겨지지 않아요/)).toBeTruthy()
    fillLogin()
    const go = await screen.findByRole('button', { name: '그래도 로그인' })
    expect(loginCalls()).toHaveLength(0)
    fireEvent.click(go)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.today))
    expect(loginCalls()).toHaveLength(1)
  })

  it('기록이 없는 체험판이면 확인 없이 바로 로그인', async () => {
    setSessionFromResponse(await tokenRes('TRIAL').json())
    responder = (url) => (url.endsWith('/api/auth/login') ? tokenRes('MEMBER') : url.endsWith('/api/prep/today') ? todayOf('NO_PLAN', null) : null)
    const router = renderApp(PATHS.login)
    fillLogin()
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.planDays))
    expect(loginCalls()).toHaveLength(1)
  })

  it.each([
    ['틀리면', () => err(401, 'INVALID_CREDENTIALS', '아이디 또는 비밀번호가 맞지 않아요'), '아이디 또는 비밀번호가 맞지 않아요'],
    ['잠겼으면', () => err(429, 'LOGIN_LOCKED', '잠겼어요', { retryAfterSeconds: 540 }), '여러 번 틀려서 잠깐 잠겼어요. 9분 뒤 다시 해 주세요'],
  ])('기록이 있어도 비밀번호가 %s 확인 창 없이 오류만, 체험판 그대로', async (_name, failure, text) => {
    setSessionFromResponse(await tokenRes('TRIAL').json())
    responder = (url) => (url.endsWith('/login/check') ? failure() : url.endsWith('/api/prep/today') ? todayOf('IN_PROGRESS', 5) : null)
    renderApp(PATHS.login)
    fillLogin()
    expect(await screen.findByText(text)).toBeTruthy()
    expect(document.querySelector('dialog[open]')).toBeNull()
    expect(loginCalls()).toHaveLength(0)
    expect(hasLoginSession()).toBe(true)
  })

  it('기록 없는 체험판도 비밀번호가 틀리면 체험판 그대로 남음', async () => {
    setSessionFromResponse(await tokenRes('TRIAL').json())
    responder = (url) => (url.endsWith('/api/auth/login') ? err(401, 'INVALID_CREDENTIALS', '아이디 또는 비밀번호가 맞지 않아요') : url.endsWith('/api/prep/today') ? todayOf('NO_PLAN', null) : null)
    const router = renderApp(PATHS.login)
    fillLogin()
    expect(await screen.findByText('아이디 또는 비밀번호가 맞지 않아요')).toBeTruthy()
    expect(router.state.location.pathname).toBe(PATHS.login)
    expect(hasLoginSession()).toBe(true)
  })

  it('회원으로 바꾸기 화면에서 로그인으로 갈 수 있음', async () => {
    setSessionFromResponse(await tokenRes('TRIAL').json())
    const router = renderApp(PATHS.signup)
    fireEvent.click(screen.getByRole('link', { name: '이미 계정이 있어요 · 로그인' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.login))
  })

  it('돌아갈 곳은 챌린지 주소만 받음', () => {
    expect(nextPathOf({ next: '/challenge/join' })).toBe('/challenge/join')
    expect(nextPathOf({ next: 'https://evil.test' })).toBeNull()
    expect(nextPathOf({ next: '//evil.test' })).toBeNull()
    expect(nextPathOf(null)).toBeNull()
  })
})

describe('21 내 정보 계정 칸 · 로그아웃 (P29 · A05)', () => {
  const todayRes = json(200, { status: 'NO_PLAN', planId: null, plan: null, lastPlanId: null, returnContainers: [], appNotices: [] })

  it('회원: 닉네임 · 아이디, 로그아웃은 확인 없이 A05 뒤 01 (TC-109)', async () => {
    setSessionFromResponse(await tokenRes('MEMBER').json())
    responder = (url) => {
      if (url.endsWith('/api/prep/members/me/profile')) return json(200, { accountType: 'MEMBER', loginId: 'bab_sim01', nickname: '밥심' })
      if (url.endsWith('/api/auth/logout')) return new Response(null, { status: 204 })
      if (url.endsWith('/api/prep/today')) return todayRes.clone()
      return null
    }
    const router = renderApp(PATHS.me)
    expect(await screen.findByText('밥심 (bab_sim01)')).toBeTruthy()
    expect(screen.queryByRole('link', { name: '회원으로 바꾸기' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '로그아웃' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.start))
    expect(authCalls().map((c) => c.url)).toEqual(['http://prep.test/api/auth/logout'])
    expect(hasLoginSession()).toBe(false)
  })

  it('체험판: "체험판" + 회원으로 바꾸기, 로그아웃은 되돌릴 수 없다는 확인 창 먼저', async () => {
    setSessionFromResponse(await tokenRes('TRIAL').json())
    responder = (url) => {
      if (url.endsWith('/api/prep/members/me/profile')) return json(200, { accountType: 'TRIAL', loginId: null, nickname: null })
      if (url.endsWith('/api/auth/logout')) return new Response(null, { status: 204 })
      if (url.endsWith('/api/prep/today')) return todayRes.clone()
      return null
    }
    const router = renderApp(PATHS.me)
    expect(await screen.findByText('체험판')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: '회원으로 바꾸기' }).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: '로그아웃' }))
    expect(await screen.findByText(/다시 들어올 수 없어요/, { selector: 'h2' })).toBeTruthy()
    expect(authCalls()).toHaveLength(0)
    expect(hasLoginSession()).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '그래도 로그아웃' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.start))
    expect(hasLoginSession()).toBe(false)
  })

  it('프로필 칸(G-2): 회원은 누르면 그림 고르기 창, 체험판은 가입 안내 창', async () => {
    setSessionFromResponse(await tokenRes('MEMBER').json())
    responder = (url) => {
      if (url.endsWith('/api/prep/members/me/profile')) return json(200, { accountType: 'MEMBER', loginId: 'bab_sim01', nickname: '밥심', profile: { avatarKey: 'p-rice', photoId: null } })
      if (url.endsWith('/api/prep/today')) return todayRes.clone()
      return null
    }
    renderApp(PATHS.me)
    fireEvent.click(await screen.findByRole('button', { name: /밥심 \(bab_sim01\).*프로필 그림 바꾸기/ }))
    expect(await screen.findByRole('button', { name: '사진 올리기' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '그림 6' }).getAttribute('aria-pressed')).toBe('true')
    cleanup()
    setSessionFromResponse(await tokenRes('TRIAL').json())
    responder = (url) => {
      if (url.endsWith('/api/prep/members/me/profile')) return json(200, { accountType: 'TRIAL', loginId: null, nickname: null, profile: { avatarKey: null, photoId: null } })
      if (url.endsWith('/api/prep/today')) return todayRes.clone()
      return null
    }
    renderApp(PATHS.me)
    fireEvent.click(await screen.findByRole('button', { name: /프로필 그림 바꾸기/ }))
    expect(await screen.findByText(/체험판은 프로필 그림을 바꿀 수 없어요/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: '사진 올리기' })).toBeNull()
  })

  it('로그아웃을 서버가 못 받으면(연결 끊김) 로그인 그대로, 안내 문구', async () => {
    setSessionFromResponse(await tokenRes('MEMBER').json())
    responder = (url) => {
      if (url.endsWith('/api/auth/logout')) throw new TypeError('Failed to fetch')
      if (url.endsWith('/api/prep/today')) return todayRes.clone()
      return null
    }
    renderApp(PATHS.me)
    fireEvent.click(await screen.findByRole('button', { name: '로그아웃' }))
    expect((await screen.findAllByText('연결을 확인한 뒤 다시 눌러 주세요')).length).toBeGreaterThan(0)
    expect(hasLoginSession()).toBe(true)
  })
})

describe('05 개인정보 처리방침 (15-8)', () => {
  it('아이디·닉네임·비밀번호·챌린지 사진 줄, 14세 한 줄, 소셜 계정 문구 없음, 판 번호', () => {
    renderApp(PATHS.privacy)
    expect(screen.getByRole('rowheader', { name: /아이디·닉네임/ })).toBeTruthy()
    expect(screen.getByRole('rowheader', { name: /이용 기록.*대략의 지역.*쿠키/ })).toBeTruthy()
    expect(screen.getByTestId('usage-note').textContent).toMatch(/나라 밖 서버.*초대 번호는 보내지 않고/)
    expect(screen.getByText(/정확한 위치\(GPS\)/)).toBeTruthy()
    expect(screen.getByText(/비밀번호 \(되돌릴 수 없게/)).toBeTruthy()
    expect(screen.getByText(/챌린지 먹음 사진/)).toBeTruthy()
    expect(screen.queryByText(/소셜 계정/)).toBeNull()
    expect(screen.getByTestId('under14-note').textContent).toBe('만 14세 미만은 보호자와 함께 써 주세요')
    expect(screen.getByText(/탈퇴하면 계정·기록·사진을 지워요/)).toBeTruthy()
    // G-2·G-3: 프로필 사진 줄, 같은 반에 보이는 것에 프로필 사진·날짜별 메뉴 이름·그림
    expect(screen.getByText(/프로필 사진·고른 기본 그림/)).toBeTruthy()
    expect(screen.getByText(/프로필 사진·먹은 통 수·완료율·순위·사진, 챌린지에 묶인 판의 날짜별 메뉴 이름·그림/)).toBeTruthy()
    expect(screen.getByText('처리방침 판 2026-12-15')).toBeTruthy()
  })
})
