/**
 * prep-service API (v1.0 확정 16개: P01·P03 ~ P07·P09 ~ P11·P15 ~ P20·P22, dev-plan 1장)
 * - 화면 차례 1 ~ 3(10 · 11 · 12 · 13)이 부르는 것: P01 · P03 · P04 · P05 · P10 · P11
 * - 나머지는 화면 차례마다 같은 모양으로 더함 (경로는 yaml 그대로)
 * - POST·PATCH는 idempotencyKey 필수 (yaml R9). 체크·통 수 고치기는 보낼 목록(services/outbox)을 거쳐서만 부름
 */
import type { PrepBody, PrepJson } from '@/types/api'
import { apiRequest } from './client'

export const prepService = {
  /** P01 오늘 화면 값 (판 끝 판정 포함, `plan` = 판 사본) */
  getToday: (signal?: AbortSignal) => apiRequest<PrepJson<'getToday'>>('prep', '/api/prep/today', { signal }),

  /** P03 판 짜기 안내 바탕 (범위 값 ranges 포함) */
  getPlanGuide: (signal?: AbortSignal) =>
    apiRequest<PrepJson<'getPlanGuide'>>('prep', '/api/prep/plan-guide', { signal }),

  /** P04 먹을 날 달력 (첫 판 시작 날, 기록 있는 날). from·to는 한국 날짜 */
  getCalendar: (range: { from: string; to: string }, signal?: AbortSignal) =>
    apiRequest<PrepJson<'getCalendar'>>('prep', '/api/prep/calendar', { query: range, signal }),

  /** P05 기록 있는 지난 날 그날 기록 (보기만) */
  getCalendarDay: (date: string, signal?: AbortSignal) =>
    apiRequest<PrepJson<'getCalendarDay'>>('prep', `/api/prep/calendar/${encodeURIComponent(date)}`, { signal }),

  /** P10 만든 통 수 고치기 (보낼 목록 경로) */
  adjustContainerCount: (planId: number, body: PrepBody<'adjustContainerCount'>, idempotencyKey: string) =>
    apiRequest<PrepJson<'adjustContainerCount'>>('prep', `/api/prep/plans/${planId}/containers`, {
      method: 'PATCH',
      body,
      idempotencyKey,
    }),

  /** P11 통 상태 바꾸기 (먹음·못 먹음·상해서 버림·되돌리기·고치기, 보낼 목록 경로) */
  changeContainerStatus: (
    planId: number,
    containerId: number,
    body: PrepBody<'changeContainerStatus'>,
    idempotencyKey: string,
  ) =>
    apiRequest<PrepJson<'changeContainerStatus'>>(
      'prep',
      `/api/prep/plans/${planId}/containers/${containerId}/status-changes`,
      { method: 'POST', body, idempotencyKey },
    ),

  /** P12 지난 통 몰아 체크 (돌아옴 카드, 보낼 목록 경로) */
  bulkChangeContainerStatus: (planId: number, body: PrepBody<'bulkChangeContainerStatus'>, idempotencyKey: string) =>
    apiRequest<PrepJson<'bulkChangeContainerStatus'>>('prep', `/api/prep/plans/${planId}/containers/bulk-status-changes`, {
      method: 'POST',
      body,
      idempotencyKey,
    }),

  /** P28 체험판을 회원으로 바꾸기 (같은 sub, 기록 그대로 이어 감, v1.1) */
  convertTrialToMember: (body: PrepBody<'convertTrialToMember'>, idempotencyKey: string) =>
    apiRequest<PrepJson<'convertTrialToMember'>>('prep', '/api/prep/members/me/account', {
      method: 'POST',
      body,
      idempotencyKey,
    }),

  /** P29 내 계정 보기 (계정 종류·아이디·닉네임, v1.1) */
  getMyAccount: (signal?: AbortSignal) =>
    apiRequest<PrepJson<'getMyAccount'>>('prep', '/api/prep/members/me/profile', { signal }),
}
