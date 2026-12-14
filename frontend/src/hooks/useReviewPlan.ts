/**
 * 판 돌아보기 화면(15 · 16 · 17)이 함께 쓰는 판 값
 * - 판 사본(P01 plan) + 못 보낸 바뀜(빈칸 메우기 · 까닭 포함)을 얹은 값 = 10 · 13과 같은 숫자 (기기 먼저, 끊겨도 같음)
 * - 돌아볼 판 = 오늘 화면이 판 끝 입구(상태 G)를 보이는 판
 */
import { useMemo } from 'react'
import { reviewListsOf, type ReviewLists } from '@/domain/review/review'
import type { PlanSnapshot } from '@/domain/plan/types'
import { useTodayView, type TodayView } from './useToday'

export interface ReviewPlan {
  view: TodayView
  plan: PlanSnapshot | null
  planId: number | null
  lists: ReviewLists | null
  /** 판이 끝난 날 (서버 판 끝 요약, 없으면 마지막 먹을 날) */
  endedDate: string | null
}

export function useReviewPlan(): ReviewPlan {
  const view = useTodayView()
  const plan = view.phase === 'review' ? (view.today?.plan ?? null) : null
  const lists = useMemo(() => (plan ? reviewListsOf(plan.containers) : null), [plan])
  const endedDate = view.today?.planEndSummary?.endedDate ?? view.review?.lastMealDate ?? null
  return { view, plan, planId: plan?.planId ?? null, lists, endedDate }
}
