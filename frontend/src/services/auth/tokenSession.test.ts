import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/services/api/errors'
import { apiRequest } from '@/services/api/client'
import { getAuthorizationHeader, getSessionSub } from '@/store/authSession'
import { DEVICE_SUB_KEY } from '@/store/devSub'
import {
  getAccessToken,
  getSessionAccount,
  hasSession,
  logoutSession,
  refreshSession,
  resetTokenSessionForTest,
  restoreSession,
  setSessionFromResponse,
  subFromAccessToken,
} from './tokenSession'

/** 몸통이 {"sub":"..."} 인 가짜 JWT */
function jwt(sub: string): string {
  const body = btoa(JSON.stringify({ sub })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `e30.${body}.sig`
}

const account = { accountType: 'MEMBER', loginId: 'bab_sim01', nickname: '밥심' } as const
const tokenBody = (sub: string, expiresIn = 1800, acc: object = account) =>
  JSON.stringify({ accessToken: jwt(sub), tokenType: 'Bearer', expiresIn, account: acc })
const ok = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'application/json' } })
const invalid = () =>
  new Response(JSON.stringify({ code: 'REFRESH_TOKEN_INVALID', message: '다시 로그인해 주세요', details: [], context: null }), {
    status: 401,
    headers: { 'content-type': 'application/json' },
  })
const gateway401 = () => new Response('{"message":"Unauthorized"}', { status: 401, headers: { 'content-type': 'application/json' } })

let fetchMock: ReturnType<typeof vi.fn>
const urlOf = (call: unknown[]) => String(call[0])
const callsTo = (path: string) => fetchMock.mock.calls.filter((c) => urlOf(c).endsWith(path))

beforeEach(() => {
  window.__runtime_config__ = { PREP_HOST: 'http://gw.test', RECIPE_HOST: 'http://gw.test', AUTH_MODE: 'token', DEV_USER_SUB: '', APP_VERSION: '1' }
  window.localStorage.clear()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  resetTokenSessionForTest()
  delete window.__runtime_config__
  vi.unstubAllGlobals()
})

describe('토큰 몸통에서 sub 읽기', () => {
  it('sub를 읽고, 모양이 틀리면 null', () => {
    expect(subFromAccessToken(jwt('11111111-2222-3333-4444-555555555555'))).toBe('11111111-2222-3333-4444-555555555555')
    expect(subFromAccessToken('abc')).toBeNull()
    expect(subFromAccessToken('a.!!!.c')).toBeNull()
  })
})

describe('앱을 열 때 (restoreSession)', () => {
  it('갱신 쿠키가 맞으면 로그인 상태 (TC-108 앞부분), 쿠키를 실어 보냄', async () => {
    fetchMock.mockResolvedValueOnce(ok(tokenBody('sub-a')))
    await restoreSession()
    expect(hasSession()).toBe(true)
    expect(getSessionSub()).toBe('sub-a')
    expect(getSessionAccount()?.nickname).toBe('밥심')
    expect((fetchMock.mock.calls[0][1] as RequestInit).credentials).toBe('include')
    expect(await getAuthorizationHeader()).toBe(`Bearer ${jwt('sub-a')}`)
  })

  it('401이고 옛 체험 번호가 없으면 로그인 전 (01이 보임), A06은 부르지 않음', async () => {
    fetchMock.mockResolvedValueOnce(invalid())
    await restoreSession()
    expect(hasSession()).toBe(false)
    expect(callsTo('/api/auth/trial/claim')).toHaveLength(0)
  })

  it('401이고 옛 체험 번호가 있으면 A06 한 번으로 옮기고 열쇠를 지움 (TC-110)', async () => {
    window.localStorage.setItem(DEVICE_SUB_KEY, 'trial-3f2c9a7e-5b1d-4c8e-9f0a-1b2c3d4e5f60')
    fetchMock.mockResolvedValueOnce(invalid()).mockResolvedValueOnce(ok(tokenBody('trial-3f2c9a7e-5b1d-4c8e-9f0a-1b2c3d4e5f60', 1800, { accountType: 'TRIAL', loginId: null, nickname: null })))
    await restoreSession()
    expect(hasSession()).toBe(true)
    expect(getSessionSub()).toBe('trial-3f2c9a7e-5b1d-4c8e-9f0a-1b2c3d4e5f60')
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual({ legacySub: 'trial-3f2c9a7e-5b1d-4c8e-9f0a-1b2c3d4e5f60' })
    expect(window.localStorage.getItem(DEVICE_SUB_KEY)).toBeNull()
  })

  it('A06도 401이면 로그인 전이고, 열쇠는 지움 (두 번째 시도 없음)', async () => {
    window.localStorage.setItem(DEVICE_SUB_KEY, 'trial-x')
    fetchMock.mockResolvedValueOnce(invalid()).mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'INVALID_CREDENTIALS', message: '이전 체험 기록을 찾지 못했어요', details: [], context: null }), { status: 401, headers: { 'content-type': 'application/json' } }),
    )
    await restoreSession()
    expect(hasSession()).toBe(false)
    expect(window.localStorage.getItem(DEVICE_SUB_KEY)).toBeNull()
  })

  it('연결이 끊겼으면 옛 번호를 지우지 않음 (다음에 다시 시도)', async () => {
    window.localStorage.setItem(DEVICE_SUB_KEY, 'trial-x')
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await restoreSession()
    expect(hasSession()).toBe(false)
    expect(window.localStorage.getItem(DEVICE_SUB_KEY)).toBe('trial-x')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('API 401 → 갱신 한 번 → 같은 요청 다시 (TC-113)', () => {
  it('만료 401이면 A04 한 번 뒤 같은 요청이 성공', async () => {
    setSessionFromResponse(JSON.parse(tokenBody('sub-a')))
    fetchMock
      .mockResolvedValueOnce(gateway401()) // 첫 요청
      .mockResolvedValueOnce(ok(tokenBody('sub-a'))) // A04
      .mockResolvedValueOnce(ok('{"hello":1}')) // 다시 보낸 요청
    const res = await apiRequest<{ hello: number }>('prep', '/api/prep/today')
    expect(res).toEqual({ hello: 1 })
    expect(callsTo('/api/auth/token/refresh')).toHaveLength(1)
    expect(callsTo('/api/prep/today')).toHaveLength(2)
  })

  it('동시에 여러 요청이 401이어도 A04는 하나만', async () => {
    setSessionFromResponse(JSON.parse(tokenBody('sub-a')))
    fetchMock.mockImplementation(async (input: unknown) => {
      const url = String(input)
      if (url.endsWith('/api/auth/token/refresh')) return ok(tokenBody('sub-a'))
      const headers = (fetchMock.mock.calls.find((c) => c[0] === input) ?? [])[1] as RequestInit | undefined
      void headers
      // 첫 번째 시도(앞 3번 호출)는 401, 그 뒤는 성공
      const prepCalls = fetchMock.mock.calls.filter((c) => !String(c[0]).includes('/api/auth/')).length
      return prepCalls <= 3 ? gateway401() : ok('{"ok":true}')
    })
    const results = await Promise.all([
      apiRequest('prep', '/api/prep/a'),
      apiRequest('prep', '/api/prep/b'),
      apiRequest('prep', '/api/prep/c'),
    ])
    expect(results).toHaveLength(3)
    expect(callsTo('/api/auth/token/refresh')).toHaveLength(1)
  })

  it('갱신도 401이면 처음 401을 그대로 던지고 로그인 전이 됨 (또 갱신하지 않음)', async () => {
    setSessionFromResponse(JSON.parse(tokenBody('sub-a')))
    fetchMock.mockResolvedValueOnce(gateway401()).mockResolvedValueOnce(invalid())
    await expect(apiRequest('prep', '/api/prep/today')).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' })
    expect(hasSession()).toBe(false)
    expect(callsTo('/api/auth/token/refresh')).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('회원 없음(MEMBER_NOT_FOUND) 401은 토큰 문제가 아니라서 갱신하지 않음', async () => {
    setSessionFromResponse(JSON.parse(tokenBody('sub-a')))
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'MEMBER_NOT_FOUND', message: 'x', details: [], context: null }), { status: 401, headers: { 'content-type': 'application/json' } }),
    )
    await expect(apiRequest('prep', '/api/prep/today')).rejects.toBeInstanceOf(ApiError)
    expect(callsTo('/api/auth/token/refresh')).toHaveLength(0)
  })

  it('접근 토큰이 곧 끝나면 요청 전에 미리 새로 받음', async () => {
    setSessionFromResponse(JSON.parse(tokenBody('sub-a', 5))) // 5초 남음 (10초 안쪽이면 미리 갱신)
    fetchMock.mockResolvedValueOnce(ok(tokenBody('sub-a', 1800)))
    expect(await getAccessToken()).toBe(jwt('sub-a'))
    expect(callsTo('/api/auth/token/refresh')).toHaveLength(1)
  })
})

describe('로그아웃 (A05)', () => {
  it('성공하면 세션이 지워지고, 서버가 못 받으면 던지고 세션은 그대로', async () => {
    setSessionFromResponse(JSON.parse(tokenBody('sub-a')))
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(logoutSession()).rejects.toBeInstanceOf(ApiError)
    expect(hasSession()).toBe(true)
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await logoutSession()
    expect(hasSession()).toBe(false)
    expect(await getAuthorizationHeader()).toBeNull()
  })
})

describe('갱신 연결 문제', () => {
  it('연결이 끊긴 갱신은 세션을 지우지 않고 false', async () => {
    setSessionFromResponse(JSON.parse(tokenBody('sub-a')))
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await refreshSession()).toBe(false)
    expect(hasSession()).toBe(true)
  })
})
