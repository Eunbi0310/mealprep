/**
 * API 층 (D-20: fetch + openapi-typescript 형)
 * - 주소: runtime-env.js의 PREP_HOST·RECIPE_HOST (전환 스위치 MOCK_MODE에 따라 Prism 4010·4011 또는 진입점 흉내 8080) — ALLOW: 설정 스위치 이름
 * - 머리글: Authorization(prep만, recipe GET은 로그인 없이), X-Client-Version, 필요할 때 Idempotency-Key
 * - 실패는 모두 ApiError 한 모양으로 던짐 (errors.ts)
 * - 진입점 401(접근 토큰 만료)이면 A04로 새 토큰을 한 번 받아 같은 요청을 다시 보냄 (v1.1, 두 번째 401은 그대로 던짐)
 */
import { getAppVersion, getAuthMode, getServiceHost, type ServiceName } from '@/config/runtime'
import { refreshSession } from '@/services/auth/tokenSession'
import { getAuthorizationHeader } from '@/store/authSession'
import { ApiError, normalizeHttpError, normalizeNetworkError } from './errors'
import { API_TIMEOUT_MS } from './config'

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

export interface RequestOptions {
  method?: HttpMethod
  /** 경로 뒤 질의 값 (undefined는 뺌) */
  query?: Record<string, string | number | boolean | undefined>
  /** JSON으로 보낼 본문 */
  body?: unknown
  /** POST·PATCH 12개 경로에 필수 (prep yaml R9). 보낼 목록 한 건마다 같은 키로 다시 보냄 */
  idempotencyKey?: string
  /** 로그인 머리글 붙임 여부. 기본: prep은 붙임, recipe는 안 붙임 */
  auth?: boolean
  /** 부른 쪽 취소 (TanStack Query signal) */
  signal?: AbortSignal
  /** 시간 제한(ms). 기본 API_TIMEOUT_MS */
  timeoutMs?: number
}

function buildUrl(service: ServiceName, path: string, query?: RequestOptions['query']): string {
  const url = `${getServiceHost(service)}${path.startsWith('/') ? path : `/${path}`}`
  if (!query) return url
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.append(key, String(value))
  }
  const qs = params.toString()
  return qs ? `${url}?${qs}` : url
}

async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204) return null
  const text = await response.text()
  if (text === '') return null
  const type = response.headers.get('content-type') ?? ''
  if (type.includes('json')) {
    try {
      return JSON.parse(text)
    } catch {
      return text
    }
  }
  return text
}

/**
 * 공통 요청 함수. 성공이면 본문(JSON)을, 실패면 ApiError를 던짐
 * @example apiRequest<TodayResponse>('prep', '/api/prep/today')
 */
export async function apiRequest<T>(
  service: ServiceName,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const useAuth = options.auth ?? service === 'prep'
  try {
    return await sendRequest<T>(service, path, options)
  } catch (error) {
    // 토큰 만료: 진입점이 주는 401(code UNAUTHORIZED)만. 회원 없음(MEMBER_NOT_FOUND) 같은 401은 토큰 문제가 아님
    const expired = error instanceof ApiError && error.status === 401 && error.code === 'UNAUTHORIZED'
    if (!(useAuth && expired && getAuthMode() === 'token' && !options.signal?.aborted)) throw error
    if (!(await refreshSession())) throw error
    return sendRequest<T>(service, path, options)
  }
}

async function sendRequest<T>(
  service: ServiceName,
  path: string,
  options: RequestOptions,
): Promise<T> {
  const { method = 'GET', query, body, idempotencyKey, signal, timeoutMs = API_TIMEOUT_MS } = options
  const useAuth = options.auth ?? service === 'prep'

  const headers = new Headers({ Accept: 'application/json' })
  const version = getAppVersion()
  if (version) headers.set('X-Client-Version', version)
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey)
  if (useAuth) {
    const authorization = await getAuthorizationHeader()
    if (authorization) headers.set('Authorization', authorization)
  }

  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  const combined = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal

  let response: Response
  try {
    response = await fetch(buildUrl(service, path, query), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: combined,
    })
  } catch (cause) {
    // 부른 쪽이 취소한 것은 그대로 (TanStack Query가 취소로 다룸)
    if (signal?.aborted) throw cause
    throw normalizeNetworkError(timeoutSignal.aborted ? timeoutSignal.reason : cause)
  }

  const data = await readBody(response)
  if (!response.ok) {
    throw normalizeHttpError(response.status, data, response.headers.get('Retry-After'))
  }
  return data as T
}

export { ApiError }
