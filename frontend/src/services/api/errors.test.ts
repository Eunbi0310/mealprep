import { describe, expect, it } from 'vitest'
import { ApiError, CLIENT_ERROR_MESSAGES, normalizeHttpError, normalizeNetworkError, parseRetryAfter } from './errors'

describe('normalizeHttpError', () => {
  it('서비스 ErrorResponse는 code·message·details·context를 그대로 씀', () => {
    const error = normalizeHttpError(400, {
      code: 'VALIDATION_ERROR',
      message: '통 수를 다시 골라 주세요',
      details: [{ field: 'containerCount', reason: '1 ~ 28 사이여야 함' }],
      context: null,
    })
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(400)
    expect(error.code).toBe('VALIDATION_ERROR')
    expect(error.message).toBe('통 수를 다시 골라 주세요')
    expect(error.details).toEqual([{ field: 'containerCount', reason: '1 ~ 28 사이여야 함' }])
    expect(error.context).toBeNull()
    expect(error.isRetryable).toBe(false)
  })

  it('409 context 값(inProgressPlanId)을 다음 동작용으로 넘김', () => {
    const error = normalizeHttpError(409, {
      code: 'PLAN_IN_PROGRESS_EXISTS',
      message: '이미 진행 중인 판이 있어요',
      details: [],
      context: { inProgressPlanId: 1042 },
    })
    expect(error.code).toBe('PLAN_IN_PROGRESS_EXISTS')
    expect(error.context).toEqual({ inProgressPlanId: 1042 })
  })

  it('recipe 오류 이름(CONTENT_UNAVAILABLE)도 같은 모양으로 맞춤', () => {
    const error = normalizeHttpError(503, {
      code: 'CONTENT_UNAVAILABLE',
      message: '지금은 볼 수 없어요',
      details: [],
      context: null,
    })
    expect(error.code).toBe('CONTENT_UNAVAILABLE')
    expect(error.isRetryable).toBe(true)
  })

  it('진입점 401 {"message":"Unauthorized"}(code 없음)은 UNAUTHORIZED + 한국어 문구', () => {
    const error = normalizeHttpError(401, { message: 'Unauthorized' })
    expect(error.code).toBe('UNAUTHORIZED')
    expect(error.message).toBe(CLIENT_ERROR_MESSAGES.UNAUTHORIZED)
    expect(error.details).toEqual([])
  })

  it('진입점 429(code 없음)는 TOO_MANY_REQUESTS, Retry-After 초를 읽음', () => {
    const error = normalizeHttpError(429, null, '7')
    expect(error.code).toBe('TOO_MANY_REQUESTS')
    expect(error.retryAfterSeconds).toBe(7)
    expect(error.isRetryable).toBe(true)
  })

  it('JSON이 아닌 5xx 본문은 INTERNAL_ERROR', () => {
    const error = normalizeHttpError(502, '<html>Bad Gateway</html>')
    expect(error.code).toBe('INTERNAL_ERROR')
    expect(error.message).toBe(CLIENT_ERROR_MESSAGES.INTERNAL_ERROR)
  })

  it('모르는 code는 상태로 다시 정하고, 모양이 틀린 details 항목은 버림', () => {
    const error = normalizeHttpError(400, {
      code: 'SOMETHING_NEW',
      message: '새 오류',
      details: [{ field: 'a' }, { field: 'b', reason: '틀림' }, 'x'],
      context: [],
    })
    expect(error.code).toBe('UNKNOWN_ERROR')
    expect(error.details).toEqual([{ field: 'b', reason: '틀림' }])
    expect(error.context).toBeNull()
  })
})

describe('normalizeNetworkError', () => {
  it('fetch TypeError(연결 끊김)는 NETWORK_ERROR, status 0, 다시 보낼 수 있음', () => {
    const error = normalizeNetworkError(new TypeError('Failed to fetch'))
    expect(error.status).toBe(0)
    expect(error.code).toBe('NETWORK_ERROR')
    expect(error.isRetryable).toBe(true)
  })

  it('TimeoutError는 TIMEOUT', () => {
    const error = normalizeNetworkError(new DOMException('timed out', 'TimeoutError'))
    expect(error.code).toBe('TIMEOUT')
  })
})

describe('parseRetryAfter', () => {
  it('HTTP 날짜를 남은 초로 바꿈', () => {
    const now = Date.parse('2026-12-12T00:00:00Z')
    expect(parseRetryAfter('Sat, 12 Dec 2026 00:00:30 GMT', now)).toBe(30)
  })
  it('빈 값·이상한 값은 null', () => {
    expect(parseRetryAfter(null)).toBeNull()
    expect(parseRetryAfter('soon')).toBeNull()
  })
})
