/**
 * 판 짜기 · 만든 통 API (prep yaml P06 · P07 · P09)
 * - P06 판 시작: 버튼으로 다시 누를 때 같은 멱등 키를 씀 (보낼 목록에 넣지 않음, 외부 시퀀스 01 · 02)
 * - P07 내 메뉴 이름: 바로 보냄 (실패면 "저장하지 못했어요. 다시 눌러 주세요", 외부 시퀀스 03 5장)
 * - P09 만든 통 기록: 보낼 목록(services/outbox)을 거쳐서만 부름 (외부 시퀀스 04 3장)
 */
import type { PrepBody, PrepJson } from '@/types/api'
import { apiRequest } from './client'

export const planCreationService = {
  /** P06 판 시작 (첫 가입이면 consent 함께, 가입 + 판 시작 한 트랜잭션) */
  startPlan: (body: PrepBody<'startPlan'>, idempotencyKey: string) =>
    apiRequest<PrepJson<'startPlan'>>('prep', '/api/prep/plans', { method: 'POST', body, idempotencyKey }),

  /** P07 내 메뉴 이름 적기 (이 판에만, 레시피 목록과 섞이지 않음) */
  addMyMenu: (planId: number, body: PrepBody<'addMyMenu'>, idempotencyKey: string) =>
    apiRequest<PrepJson<'addMyMenu'>>('prep', `/api/prep/plans/${planId}/my-menus`, {
      method: 'POST',
      body,
      idempotencyKey,
    }),

  /** P09 만든 통 기록 (보낼 목록 경로) */
  recordContainers: (planId: number, body: PrepBody<'recordContainers'>, idempotencyKey: string) =>
    apiRequest<PrepJson<'recordContainers'>>('prep', `/api/prep/plans/${planId}/containers`, {
      method: 'POST',
      body,
      idempotencyKey,
    }),
}
