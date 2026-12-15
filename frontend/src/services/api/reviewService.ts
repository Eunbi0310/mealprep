/**
 * prep-service API: 판 끝 돌아보기 · 다음 판 · 알림 · 탈퇴 (화면 차례 6 ~ 8: 15 ~ 22)
 * - P17 돌아보기 · P18 빈칸 메우기 · P19 까닭과 양 · P20 판 결과 · P22 다음 판 일수 · P15 알림 동의 · P16 탈퇴
 * - P18 · P19는 보낼 목록 경로 (yaml, HL 6.6 "7개 경로"): 화면은 부르지 않고 services/outbox가 같은 키로 부름
 * - 경로·형은 docs/design/api/prep-service-api.yaml 그대로
 */
import type { PrepBody, PrepJson } from '@/types/api'
import { apiRequest } from './client'

export const reviewService = {
  /** P17 판 돌아보기 (빈칸 통, 까닭 물을 통). 끝 조건 전이면 409 PLAN_IN_PROGRESS */
  getPlanReview: (planId: number, signal?: AbortSignal) =>
    apiRequest<PrepJson<'getPlanReview'>>('prep', `/api/prep/plans/${planId}/review`, { signal }),

  /** P18 판 끝 빈칸 메우기 (보낼 목록 경로) */
  fillBlanks: (planId: number, body: PrepBody<'fillBlanks'>, idempotencyKey: string) =>
    apiRequest<PrepJson<'fillBlanks'>>('prep', `/api/prep/plans/${planId}/blank-fills`, {
      method: 'POST',
      body,
      idempotencyKey,
    }),

  /** P19 통별 까닭·양 답 + 나만의 기준 (보낼 목록 경로, 한 판에 한 번) */
  recordReflection: (planId: number, body: PrepBody<'recordReflection'>, idempotencyKey: string) =>
    apiRequest<PrepJson<'recordReflection'>>('prep', `/api/prep/plans/${planId}/reflection`, {
      method: 'POST',
      body,
      idempotencyKey,
    }),

  /** P20 판 결과 (완료율 · 나만의 기준 · 다음 판 기본 일수) */
  getPlanResult: (planId: number, signal?: AbortSignal) =>
    apiRequest<PrepJson<'getPlanResult'>>('prep', `/api/prep/plans/${planId}/result`, { signal }),

  /** P21 판 결과 고치기 (판 끝 뒤 통 상태 하나, 응답을 기다림 · 보낼 목록 아님) */
  correctPlanResult: (planId: number, body: PrepBody<'correctPlanResult'>, idempotencyKey: string) =>
    apiRequest<PrepJson<'correctPlanResult'>>('prep', `/api/prep/plans/${planId}/result`, {
      method: 'PATCH',
      body,
      idempotencyKey,
    }),

  /** P22 다음 판까지 일수 정하기 (PUT, 같은 값 다시 와도 바뀜 없음) */
  setNextSchedule: (planId: number, body: PrepBody<'setNextSchedule'>) =>
    apiRequest<PrepJson<'setNextSchedule'>>('prep', `/api/prep/plans/${planId}/next-schedule`, { method: 'PUT', body }),

  /** P15 알림 동의 · 기기 토큰 (받음이면 기기 토큰 필수) */
  setNotificationConsent: (body: PrepBody<'setNotificationConsent'>) =>
    apiRequest<PrepJson<'setNotificationConsent'>>('prep', '/api/prep/members/me/notification-consent', {
      method: 'PUT',
      body,
    }),

  /** P16 탈퇴 (204, 다시 불러도 204) */
  withdrawMember: () => apiRequest<null>('prep', '/api/prep/members/me', { method: 'DELETE' }),
}
