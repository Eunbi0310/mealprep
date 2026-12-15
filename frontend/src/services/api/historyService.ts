/**
 * 20 돌아보기가 쓰는 API (F-3)
 * - P02 지난 판 목록 (끝난 판, 최근 먼저, endDate = 마지막 먹을 날)
 */
import type { PrepJson, PrepSchema } from '@/types/api'
import { apiRequest } from './client'

export type EndedPlan = PrepSchema<'EndedPlanSummary'>
export type EndedPlanList = PrepJson<'listEndedPlans'>

export const historyService = {
  /** P02 지난 판 목록 */
  listEndedPlans: (signal?: AbortSignal) =>
    apiRequest<EndedPlanList>('prep', '/api/prep/plans', { query: { status: 'ended' }, signal }),
}
