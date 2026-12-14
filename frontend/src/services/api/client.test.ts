import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from './client'
import { ApiError } from './errors'

const jsonResponse = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

beforeEach(() => {
  window.__runtime_config__ = {
    PREP_HOST: 'http://localhost:4010',
    RECIPE_HOST: 'http://localhost:4011',
    AUTH_MODE: 'dev',
    DEV_USER_SUB: 'tester-a',
    APP_VERSION: '0.1.0',
  }
})

afterEach(() => {
  delete window.__runtime_config__
})

describe('apiRequest', () => {
  it('prep 요청에 dev 로그인 머리글(Bearer dev-{sub})과 앱 버전을 붙임', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { planId: 1 }))
    vi.stubGlobal('fetch', fetchMock)

    const data = await apiRequest<{ planId: number }>('prep', '/api/prep/today')

    expect(data).toEqual({ planId: 1 })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://localhost:4010/api/prep/today')
    const headers = new Headers(init.headers)
    expect(headers.get('Authorization')).toBe('Bearer dev-tester-a')
    expect(headers.get('X-Client-Version')).toBe('0.1.0')
  })

  it('recipe GET은 로그인 머리글 없이, 질의 값은 undefined를 뺌', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { lines: [] }))
    vi.stubGlobal('fetch', fetchMock)

    await apiRequest('recipe', '/api/recipes', { query: { page: 1, keyword: undefined } })

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://localhost:4011/api/recipes?page=1')
    expect(new Headers(init.headers).has('Authorization')).toBe(false)
  })

  it('POST는 Idempotency-Key·JSON 본문을 보냄', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(201, { ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    await apiRequest('prep', '/api/prep/plans', { method: 'POST', body: { days: 5 }, idempotencyKey: 'k-1' })

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    const headers = new Headers(init.headers)
    expect(headers.get('Idempotency-Key')).toBe('k-1')
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(init.body).toBe('{"days":5}')
  })

  it('실패 응답은 정규화된 ApiError로 던짐', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(404, { code: 'PLAN_NOT_FOUND', message: '판을 찾을 수 없어요', details: [], context: null }),
      ),
    )
    await expect(apiRequest('prep', '/api/prep/plans/9/result')).rejects.toMatchObject({
      status: 404,
      code: 'PLAN_NOT_FOUND',
    })
  })

  it('연결 끊김은 NETWORK_ERROR ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const error = await apiRequest('prep', '/api/prep/today').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).code).toBe('NETWORK_ERROR')
  })
})
