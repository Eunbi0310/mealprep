import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAuthorizationHeader, setAccessTokenProvider } from '@/store/authSession'

const h = vi.hoisted(() => ({
  settings: null as Record<string, unknown> | null,
  redirectArgs: null as unknown,
  user: null as unknown,
  silent: vi.fn(),
}))

vi.mock('oidc-client-ts', () => ({
  UserManager: class {
    constructor(settings: Record<string, unknown>) {
      h.settings = settings
    }
    async signinRedirect(args: unknown) {
      h.redirectArgs = args
    }
    async getUser() {
      return h.user
    }
    async signinSilent() {
      return h.silent()
    }
    async removeUser() {}
    async signinRedirectCallback() {
      return h.user
    }
  },
}))

import { cognitoLogoutUrl, LoginConfigError, loginErrorText, resetLoginForTest, restoreLogin, startLogin } from './login'

const base = {
  PREP_HOST: 'https://x.test',
  RECIPE_HOST: 'https://x.test',
  AUTH_MODE: 'cognito',
  COGNITO_REGION: 'ap-northeast-2',
  COGNITO_USER_POOL_ID: 'ap-northeast-2_AbCd',
  COGNITO_APP_CLIENT_ID: 'client123',
  COGNITO_DOMAIN: 'mealprep.auth.ap-northeast-2.amazoncognito.com',
  OAUTH_REDIRECT_URI: 'https://mealprep.test/auth/callback',
  COGNITO_IDP_KAKAO: '',
  COGNITO_IDP_GOOGLE: 'Google',
}

beforeEach(() => {
  window.__runtime_config__ = { ...base }
  resetLoginForTest()
  h.settings = null
  h.redirectArgs = null
  h.user = null
  sessionStorage.clear()
})

afterEach(() => {
  setAccessTokenProvider(null)
  delete window.__runtime_config__
})

describe('cognito 로그인 요청 값', () => {
  it('구글: identity_provider=Google, 범위 openid, 코드 흐름(PKCE), 주소는 설정에서', async () => {
    await expect(startLogin('google', { kind: 'relogin', over14Confirmed: true })).resolves.toBe('redirected')
    expect(h.redirectArgs).toEqual({ extraQueryParams: { identity_provider: 'Google' } })
    expect(h.settings).toMatchObject({
      authority: 'https://cognito-idp.ap-northeast-2.amazonaws.com/ap-northeast-2_AbCd',
      client_id: 'client123',
      redirect_uri: 'https://mealprep.test/auth/callback',
      response_type: 'code',
      scope: 'openid',
    })
  })
  it('로그아웃 주소: Cognito /logout, logout_uri는 첫 주소 /', () => {
    const u = new URL(cognitoLogoutUrl())
    expect(u.origin + u.pathname).toBe('https://mealprep.auth.ap-northeast-2.amazoncognito.com/logout')
    expect(u.searchParams.get('client_id')).toBe('client123')
    expect(u.searchParams.get('logout_uri')).toBe('https://mealprep.test/')
  })
  it('도메인에 https:// 가 이미 있어도 한 번만', () => {
    window.__runtime_config__ = { ...base, COGNITO_DOMAIN: 'https://d.example.com/' }
    expect(cognitoLogoutUrl().startsWith('https://d.example.com/logout?')).toBe(true)
  })
})

describe('cognito 값이 빈 값일 때', () => {
  it('로그인 단추: 화면이 죽지 않고 LoginConfigError, 이어서 할 일은 남기지 않음', async () => {
    window.__runtime_config__ = { ...base, COGNITO_REGION: '', COGNITO_USER_POOL_ID: '', COGNITO_APP_CLIENT_ID: '' }
    const err = await startLogin('google', { kind: 'relogin', over14Confirmed: true }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(LoginConfigError)
    expect(sessionStorage.getItem('mealprep.loginIntent')).toBeNull()
    expect(loginErrorText(err, '기본')).toContain('설정이 아직 준비되지 않았어요')
    expect(loginErrorText(new Error('x'), '기본')).toBe('기본')
  })
  it('앱 열 때(restoreLogin)는 오류 없이 로그인 없음으로 시작', async () => {
    window.__runtime_config__ = { ...base, COGNITO_REGION: '' }
    await expect(restoreLogin()).resolves.toBeUndefined()
  })
})

describe('Authorization 머리글', () => {
  const user = (over: Record<string, unknown>) => ({
    profile: { sub: 'sub-1' },
    id_token: 'ID-TOKEN',
    access_token: 'ACCESS-TOKEN',
    refresh_token: 'REFRESH',
    expired: false,
    ...over,
  })
  it('접근 토큰을 Bearer로 붙임 (ID 토큰 아님)', async () => {
    h.user = user({})
    await restoreLogin()
    await expect(getAuthorizationHeader()).resolves.toBe('Bearer ACCESS-TOKEN')
  })
  it('접근 토큰이 끝났으면 갱신 토큰으로 새로 받은 접근 토큰을 붙임', async () => {
    h.user = user({ expired: true })
    h.silent.mockResolvedValue(user({ access_token: 'NEW-ACCESS' }))
    await restoreLogin()
    await expect(getAuthorizationHeader()).resolves.toBe('Bearer NEW-ACCESS')
    expect(h.silent).toHaveBeenCalledTimes(1)
  })
})
