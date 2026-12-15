/**
 * 로그인 API A01 ~ A07 (prep-service yaml /api/auth/*)
 * - 갱신 토큰은 서버가 HttpOnly 쿠키로 둠. 화면은 쿠키를 읽지 못하고 요청에 실어 보내기만 함 (credentials)
 * - 로그인 머리글(Authorization)을 쓰지 않음: client.ts의 apiRequest를 거치지 않아 401 자동 갱신과 엉키지 않음
 * - 실패는 모두 ApiError (errors.ts)
 */
import { getAppVersion, getServiceHost, isMockMode } from '@/config/runtime'
import { API_TIMEOUT_MS } from './config'
import { normalizeHttpError, normalizeNetworkError } from './errors'
import type { components } from './generated/prep-service'

export type AuthTokenResponse = components['schemas']['AuthTokenResponse']
export type AccountInfo = components['schemas']['AccountInfo']
export type SignupRequest = components['schemas']['SignupRequest']
export type LoginRequest = components['schemas']['LoginRequest']

async function authRequest<T>(path: string, body?: unknown): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' })
  const version = getAppVersion()
  if (version) headers.set('X-Client-Version', version)
  if (body !== undefined) headers.set('Content-Type', 'application/json')

  let response: Response
  try {
    response = await fetch(`${getServiceHost('prep')}${path}`, {
      method: 'POST',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      // 쿠키: 목업(Prism)은 와일드카드 CORS라 쿠키 없이, 실제 진입점은 쿠키를 주고받음
      credentials: isMockMode() ? 'omit' : 'include',
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
  } catch (cause) {
    throw normalizeNetworkError(cause)
  }
  const text = await response.text()
  let data: unknown = null
  if (text !== '') {
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
  }
  if (!response.ok) throw normalizeHttpError(response.status, data, response.headers.get('Retry-After'))
  return data as T
}

export const authService = {
  /** A01 회원가입 (아이디 + 비밀번호 + 닉네임) */
  signup: (body: SignupRequest) => authRequest<AuthTokenResponse>('/api/auth/signup', body),
  /** A02 로그인 */
  login: (body: LoginRequest) => authRequest<AuthTokenResponse>('/api/auth/login', body),
  /** A07 아이디·비밀번호가 맞는지만 확인 (204, 세션·쿠키는 그대로, H-5) */
  checkLogin: (body: LoginRequest) => authRequest<null>('/api/auth/login/check', body),
  /** A03 체험판으로 진행 */
  startTrial: (privacyPolicyVersion: string) =>
    authRequest<AuthTokenResponse>('/api/auth/trial', { privacyPolicyVersion }),
  /** A04 접근 토큰 다시 받기 (갱신 토큰 쿠키) */
  refreshToken: () => authRequest<AuthTokenResponse>('/api/auth/token/refresh'),
  /** A05 로그아웃 (204) */
  logout: () => authRequest<null>('/api/auth/logout'),
  /** A06 v1.0 기기별 체험 번호를 새 토큰으로 옮기기 (한 번만) */
  claimLegacyTrial: (legacySub: string) =>
    authRequest<AuthTokenResponse>('/api/auth/trial/claim', { legacySub }),
}
