/**
 * 반 챌린지 API (v1.1: P24 ~ P27 · P30 ~ P34, dev-plan 15-4)
 * - JSON 경로는 공통 apiRequest, 사진 올리기(multipart)·사진 받기(그림 파일)는 본문 모양이 달라 여기서 같은 규칙으로 부름
 *   (머리글 Authorization · X-Client-Version, 오류는 ApiError 한 모양)
 * - P32는 보낼 목록에 넣지 않음: 연결됐을 때만 부르고, 끊기면 화면이 "연결되면 다시 눌러 주세요" (D-66)
 */
import { CHALLENGE_PHOTO_PAGE_SIZE, CHALLENGE_UPLOAD_TIMEOUT_MS } from '@/config/challenge'
import { getAppVersion, getAuthMode, getServiceHost } from '@/config/runtime'
import { refreshSession } from '@/services/auth/tokenSession'
import type { PrepBody, PrepJson } from '@/types/api'
import { getAuthorizationHeader } from '@/store/authSession'
import { API_TIMEOUT_MS } from './config'
import { apiRequest } from './client'
import { ApiError, normalizeHttpError, normalizeNetworkError } from './errors'

export interface EatenPhotoInput {
  photo: Blob
  method: 'AT_THE_TIME' | 'CORRECTION'
  pressedAt: string
  screenOpenedAt?: string | null
}

export type RawInit = { method: string; body?: FormData; timeoutMs: number; accept: string; signal?: AbortSignal }

/** 공통 apiRequest와 같은 규칙: 접근 토큰 만료(401 UNAUTHORIZED)면 새 토큰을 한 번 받아 같은 요청을 다시 보냄 */
export async function rawRequest(path: string, init: RawInit): Promise<Response> {
  try {
    return await sendRaw(path, init)
  } catch (error) {
    const expired = error instanceof ApiError && error.status === 401 && error.code === 'UNAUTHORIZED'
    if (!(expired && getAuthMode() === 'token' && !init.signal?.aborted)) throw error
    if (!(await refreshSession())) throw error
    return sendRaw(path, init)
  }
}

async function sendRaw(path: string, init: RawInit): Promise<Response> {
  const headers = new Headers({ Accept: init.accept })
  const version = getAppVersion()
  if (version) headers.set('X-Client-Version', version)
  const authorization = await getAuthorizationHeader()
  if (authorization) headers.set('Authorization', authorization)
  const timeoutSignal = AbortSignal.timeout(init.timeoutMs)
  const combined = init.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal
  let response: Response
  try {
    response = await fetch(`${getServiceHost('prep')}${path}`, { method: init.method, headers, body: init.body, signal: combined })
  } catch (cause) {
    if (init.signal?.aborted) throw cause
    throw normalizeNetworkError(timeoutSignal.aborted ? timeoutSignal.reason : cause)
  }
  if (!response.ok) {
    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }
    throw normalizeHttpError(response.status, body, response.headers.get('Retry-After'))
  }
  return response
}

export const challengeService = {
  /** P24 초대 번호로 안내 찾기 */
  findByInvite: (inviteCode: string, signal?: AbortSignal) =>
    apiRequest<PrepJson<'findChallengeByInvite'>>('prep', `/api/prep/challenge-invites/${encodeURIComponent(inviteCode)}`, { signal }),

  /** P25 참여 (본문 없음, 멱등 키만) */
  join: (challengeId: number, idempotencyKey: string) =>
    apiRequest<PrepJson<'joinChallenge'>>('prep', `/api/prep/challenges/${challengeId}/participants`, { method: 'POST', idempotencyKey }),

  /** P26 반 화면 */
  getBoard: (challengeId: number, signal?: AbortSignal) =>
    apiRequest<PrepJson<'getChallengeProgress'>>('prep', `/api/prep/challenges/${challengeId}/progress`, { signal }),

  /** P39 챌린지 달력 (기간 전체를 한 번에) */
  getCalendar: (challengeId: number, signal?: AbortSignal) =>
    apiRequest<PrepJson<'getChallengeCalendar'>>('prep', `/api/prep/challenges/${challengeId}/calendar`, { signal }),

  /** P27 그만두기 */
  quit: (challengeId: number) =>
    apiRequest<PrepJson<'quitChallenge'>>('prep', `/api/prep/challenges/${challengeId}/participants/me`, { method: 'DELETE' }),

  /** P30 챌린지 만들기 */
  create: (body: PrepBody<'createChallenge'>, idempotencyKey: string) =>
    apiRequest<PrepJson<'createChallenge'>>('prep', '/api/prep/challenges', { method: 'POST', body, idempotencyKey }),

  /** P31 내 챌린지 목록 */
  list: (signal?: AbortSignal) => apiRequest<PrepJson<'listMyChallenges'>>('prep', '/api/prep/challenges', { signal }),

  /** P33 반 사진 목록 (cursor = 앞 응답 nextCursor) */
  listPhotos: (challengeId: number, cursor: number | null, signal?: AbortSignal) =>
    apiRequest<PrepJson<'listChallengePhotos'>>('prep', `/api/prep/challenges/${challengeId}/photos`, {
      query: { cursor: cursor ?? undefined, limit: CHALLENGE_PHOTO_PAGE_SIZE },
      signal,
    }),

  /** P34 사진 한 장 (Authorization이 필요해 img src로 못 부름 → 그림 파일로 받음) */
  fetchPhoto: async (challengeId: number, photoId: number, signal?: AbortSignal): Promise<Blob> => {
    const response = await rawRequest(`/api/prep/challenges/${challengeId}/photos/${photoId}`, {
      method: 'GET',
      accept: 'image/jpeg',
      timeoutMs: API_TIMEOUT_MS,
      signal,
    })
    return response.blob()
  },

  /** P32 챌린지 판 "먹음" + 사진 (multipart 한 요청) */
  checkEatenWithPhoto: async (planId: number, containerId: number, input: EatenPhotoInput): Promise<PrepJson<'checkEatenWithPhoto'>> => {
    const form = new FormData()
    form.append('photo', input.photo, 'eaten.jpg')
    form.append('method', input.method)
    form.append('pressedAt', input.pressedAt)
    if (input.screenOpenedAt) form.append('screenOpenedAt', input.screenOpenedAt)
    const response = await rawRequest(`/api/prep/plans/${planId}/containers/${containerId}/eaten-photo`, {
      method: 'PUT',
      body: form,
      accept: 'application/json',
      timeoutMs: CHALLENGE_UPLOAD_TIMEOUT_MS,
    })
    return (await response.json()) as PrepJson<'checkEatenWithPhoto'>
  },
}
