/**
 * 오류 정규화 (D-20 "정규화 함수 한 곳")
 * 서버·진입점·연결 오류를 모두 ApiError 한 모양 { status, code, message, details, context }로 맞춤
 * - 서비스 오류: yaml ErrorResponse 그대로 (prep·recipe 같은 모양)
 * - 진입점 401: 본문 {"message":"Unauthorized"} (code 없음, dev-plan 10-3) → UNAUTHORIZED
 * - 진입점 429: code 없음 → TOO_MANY_REQUESTS (D-14, ADR-011)
 * - 연결 끊김·시간 초과: 화면 안에서만 쓰는 NETWORK_ERROR·TIMEOUT (보낼 목록 유지 판단용, HL 6.6)
 */
import type { components as PrepComponents } from './generated/prep-service'
import type { components as RecipeComponents } from './generated/recipe-service'

export type PrepErrorCode = PrepComponents['schemas']['ErrorResponse']['code']
export type RecipeErrorCode = RecipeComponents['schemas']['ErrorResponse']['code']
/** 화면이 스스로 만드는 코드 (서버는 돌려주지 않음) */
export type ClientErrorCode = 'NETWORK_ERROR' | 'TIMEOUT' | 'UNKNOWN_ERROR'
export type ApiErrorCode = PrepErrorCode | RecipeErrorCode | ClientErrorCode

export interface FieldError {
  field: string
  reason: string
}

export interface ApiErrorShape {
  /** HTTP 상태. 연결 끊김·시간 초과는 0 */
  status: number
  code: ApiErrorCode
  /** 화면에 그대로 보여도 되는 한국어 문구 */
  message: string
  details: FieldError[]
  context: Record<string, unknown> | null
  /** 429·503의 Retry-After(초). 없으면 null */
  retryAfterSeconds: number | null
}

export class ApiError extends Error implements ApiErrorShape {
  readonly status: number
  readonly code: ApiErrorCode
  readonly details: FieldError[]
  readonly context: Record<string, unknown> | null
  readonly retryAfterSeconds: number | null

  constructor(shape: ApiErrorShape) {
    super(shape.message)
    this.name = 'ApiError'
    this.status = shape.status
    this.code = shape.code
    this.details = shape.details
    this.context = shape.context
    this.retryAfterSeconds = shape.retryAfterSeconds
  }

  /** 연결 문제라 다시 보내면 되는 오류 (보낼 목록 유지) */
  get isRetryable(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500
  }
}

/**
 * 서버가 문구를 주지 않을 때만 쓰는 화면 문구 (탓하는 말 0건)
 * - uiux 문구에 맞춤: 다시 하게 할 때는 "다시 눌러 주세요"(4-4 로그인 실패 · 4-22 탈퇴 끊김), 로그인은 "다시 로그인해 주세요"(4-4)
 * - 보낼 목록의 체크는 다시 보내기를 저절로 하므로 이 문구를 띄우지 않음. 이 문구는 바로 답을 기다리는 일(스위치 · 알림 동의 등)에만 보임
 */
export const CLIENT_ERROR_MESSAGES: Record<
  'UNAUTHORIZED' | 'TOO_MANY_REQUESTS' | 'INTERNAL_ERROR' | ClientErrorCode,
  string
> = {
  UNAUTHORIZED: '다시 로그인해 주세요',
  TOO_MANY_REQUESTS: '잠시 뒤 다시 눌러 주세요',
  INTERNAL_ERROR: '지금은 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요',
  NETWORK_ERROR: '연결을 확인한 뒤 다시 눌러 주세요',
  TIMEOUT: '응답이 늦어요. 잠시 뒤 다시 눌러 주세요',
  UNKNOWN_ERROR: '잠시 문제가 생겼어요. 다시 눌러 주세요',
}

const KNOWN_CODES: ReadonlySet<string> = new Set<ApiErrorCode>([
  'VALIDATION_ERROR',
  'OUT_OF_RANGE',
  'CONSENT_REQUIRED',
  'NOT_ASKABLE_CONTAINER',
  'UNAUTHORIZED',
  'MEMBER_NOT_FOUND',
  'PLAN_NOT_FOUND',
  'CONTAINER_NOT_FOUND',
  'CHALLENGE_NOT_FOUND',
  'PARTICIPATION_NOT_FOUND',
  'PLAN_IN_PROGRESS_EXISTS',
  'CONTAINERS_ALREADY_RECORDED',
  'CONTAINERS_NOT_RECORDED',
  'BELOW_CHECKED_COUNT',
  'ALL_CONTAINERS_CHECKED',
  'PLAN_ENDED',
  'PLAN_IN_PROGRESS',
  'NEXT_PLAN_STARTED',
  'ALREADY_ANSWERED',
  'NOTIFICATION_CONSENT_REQUIRED',
  'CHALLENGE_ENDED',
  'INTERNAL_ERROR',
  'TOO_MANY_REQUESTS',
  'RECIPE_NOT_FOUND',
  'CONTENT_UNAVAILABLE',
  'NETWORK_ERROR',
  'TIMEOUT',
  'UNKNOWN_ERROR',
  // v1.1 인증 (프론트A)
  'LOGIN_ID_TAKEN',
  'INVALID_CREDENTIALS',
  'LOGIN_LOCKED',
  'REFRESH_TOKEN_INVALID',
  'ALREADY_MEMBER',
  // v1.1 챌린지·사진 (프론트B)
  'MEMBER_ACCOUNT_REQUIRED',
  'CHALLENGE_ALREADY_JOINED',
  'PHOTO_REQUIRED',
  'NOT_CHALLENGE_PLAN',
  'PHOTO_TOO_LARGE',
  'PHOTO_TYPE_NOT_ALLOWED',
  'PHOTO_NOT_FOUND',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toFieldErrors(value: unknown): FieldError[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(isRecord)
    .filter((item) => typeof item.field === 'string' && typeof item.reason === 'string')
    .map((item) => ({ field: item.field as string, reason: item.reason as string }))
}

function codeFromStatus(status: number): ApiErrorCode {
  if (status === 401) return 'UNAUTHORIZED'
  if (status === 429) return 'TOO_MANY_REQUESTS'
  if (status >= 500) return 'INTERNAL_ERROR'
  return 'UNKNOWN_ERROR'
}

function defaultMessage(code: ApiErrorCode): string {
  return code in CLIENT_ERROR_MESSAGES
    ? CLIENT_ERROR_MESSAGES[code as keyof typeof CLIENT_ERROR_MESSAGES]
    : CLIENT_ERROR_MESSAGES.UNKNOWN_ERROR
}

/** Retry-After 머리글(초 또는 HTTP 날짜) → 초 */
export function parseRetryAfter(header: string | null, now: number = Date.now()): number | null {
  if (header === null || header.trim() === '') return null
  const seconds = Number(header)
  if (Number.isFinite(seconds)) return Math.max(0, Math.floor(seconds))
  const at = Date.parse(header)
  if (Number.isNaN(at)) return null
  return Math.max(0, Math.ceil((at - now) / 1000))
}

/**
 * HTTP 응답 오류 정규화
 * @param status HTTP 상태
 * @param body 응답 본문 (JSON으로 읽은 값, 못 읽으면 문자열 또는 null)
 * @param retryAfter Retry-After 머리글 값
 */
export function normalizeHttpError(
  status: number,
  body: unknown,
  retryAfter: string | null = null,
): ApiError {
  const retryAfterSeconds = parseRetryAfter(retryAfter)
  const record = isRecord(body) ? body : null
  const bodyCode = record && typeof record.code === 'string' ? record.code : null
  const code: ApiErrorCode =
    bodyCode !== null && KNOWN_CODES.has(bodyCode) ? (bodyCode as ApiErrorCode) : codeFromStatus(status)

  // 진입점 401 본문 "Unauthorized"(영어)는 화면에 보이지 않음. 서비스가 code와 함께 준 문구만 그대로 씀
  const serverMessage =
    record && bodyCode !== null && typeof record.message === 'string' && record.message.trim() !== ''
      ? record.message
      : null

  return new ApiError({
    status,
    code,
    message: serverMessage ?? defaultMessage(code),
    details: record ? toFieldErrors(record.details) : [],
    context: record && isRecord(record.context) ? record.context : null,
    retryAfterSeconds,
  })
}

/** fetch 자체가 실패한 경우 (연결 끊김·시간 초과·그 밖). 부른 쪽이 취소한 AbortError는 client가 그대로 다시 던짐 */
export function normalizeNetworkError(cause: unknown): ApiError {
  if (cause instanceof ApiError) return cause
  const name = isRecord(cause) || cause instanceof Error ? (cause as { name?: unknown }).name : undefined
  const code: ClientErrorCode =
    name === 'TimeoutError'
      ? 'TIMEOUT'
      : cause instanceof TypeError
        ? 'NETWORK_ERROR'
        : 'UNKNOWN_ERROR'
  return new ApiError({
    status: 0,
    code,
    message: defaultMessage(code),
    details: [],
    context: null,
    retryAfterSeconds: null,
  })
}
