/**
 * 판 상태가 바뀔 때 판 짜기 쪽 조회를 새로 받게 함 (GAP-13, 브라우저 시험 1회차)
 * - P03 안내(진행 중 판 번호 · 나만의 기준) · P04 · P05 달력은 판이 시작 · 끝날 때 값이 바뀜
 * - 판 상태가 바뀌는 때: 판 끝(마지막 통 체크 · 돌아보기를 서버가 받음, P01이 ENDED, 워커가 끝낸 판을 P01에서 알게 됨),
 *   P06 판 시작, 로그인 바뀜, P16 탈퇴(22가 쿼리 캐시를 모두 비움)
 * - 무효 표시만 하면 다음에 그 화면이 열릴 때 새로 받음. 03은 들어올 때마다 새로 받음 (usePlanGuideState)
 */
import type { QueryClient } from '@tanstack/react-query'
import type { PlanGuideResponse, TodayResponse } from '@/domain/plan/types'

/** 판 상태에 따라 값이 바뀌는 판 짜기 쪽 조회 (queryKeys 첫 칸) */
export const PLAN_SETUP_QUERY_ROOTS = ['planGuide', 'calendar', 'calendarDay'] as const

export interface InvalidateOptions {
  /** 지금 화면에 있는 조회도 바로 다시 받을지 (기본 받음). 끼니 체크마다는 'none'으로 무효 표시만 */
  refetchType?: 'active' | 'none'
}

/** P03 안내 · 달력을 새로 받게 표시 (모든 사용자 몫. 오늘 값 P01은 부르는 쪽이 따로 정함) */
export function invalidatePlanState(queryClient: QueryClient, options: InvalidateOptions = {}): void {
  const refetchType = options.refetchType ?? 'active'
  for (const root of PLAN_SETUP_QUERY_ROOTS) void queryClient.invalidateQueries({ queryKey: [root], refetchType })
}

/** 오늘 값(P01)에서 판 상태만 뽑은 열쇠. 이 열쇠가 바뀌면 판이 시작 · 끝 · 바뀐 것 */
export function planStateKeyOf(today: TodayResponse): string {
  return [today.status, today.planId ?? today.plan?.planId ?? '', today.plan?.status ?? '', today.lastPlanId ?? ''].join('|')
}

/** 지금 판을 짜는 데 막히는 판 번호 (기록 전 · 진행 중 판). 판이 없거나 끝났으면 null */
export function activePlanIdOf(today: TodayResponse): number | null {
  if (today.status !== 'BEFORE_RECORD' && today.status !== 'IN_PROGRESS') return null
  return today.planId ?? today.plan?.planId ?? null
}

/** 받아 둔 P03의 진행 중 판이 오늘 값(P01)과 어긋나는지 */
export function guideDisagrees(guide: PlanGuideResponse | undefined, today: TodayResponse): boolean {
  if (!guide) return false
  return (guide.inProgressPlanId ?? null) !== activePlanIdOf(today)
}
