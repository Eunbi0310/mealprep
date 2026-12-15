/**
 * 판 끝 돌아보기 · 다음 판 · 알림 · 탈퇴 훅 (15 ~ 22)
 * - 화면은 이 훅만 부름 (가이드 규칙: services/api 직접 부르지 않음)
 * - P18 · P19는 보낼 목록으로 (기기 먼저 저장 → 화면 바로 바뀜 → 보낼 목록이 같은 키로 보냄, HL 6.6)
 * - P22 · P15 · P16은 응답을 기다림 (보낼 목록 7개 경로 밖)
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router'
import { useFeedback } from '@/components/common/feedbackContext'
import type { BlankFillRequest, ReflectionRequest, ResultCorrectionRequest } from '@/domain/plan/types'
import { hasReflectionAnswer, minDaysFromError, nextDaysRuleOf } from '@/domain/review/review'
import { PATHS } from '@/router/screens'
import { track } from '@/services/analytics/track'
import { ApiError } from '@/services/api/errors'
import { reviewService } from '@/services/api/reviewService'
import { addOutboxItem, newIdempotencyKey } from '@/services/outbox/outboxStore'
import { flushOutbox } from '@/services/outbox/outboxSync'
import type { PrepBody, PrepJson } from '@/types/api'
import { formatDate } from '@/utils/kstDate'
import { invalidateChallengeViews } from './useChallenge'
import { queryKeys } from './queryKeys'
import { useOutboxItems } from './useOutbox'
import { useSessionSub } from './useSession'

/** 409 PLAN_IN_PROGRESS · 404는 다시 불러도 같아서 다시 하지 않음 */
function retryUnlessFinal(count: number, error: unknown): boolean {
  if (error instanceof ApiError && !error.isRetryable) return false
  return count < 2
}

/** P17 판 돌아보기 (빈칸 통 · 까닭 물을 통 · 이미 남긴 답). planId가 없거나 enabled=false면 부르지 않음 */
export function usePlanReview(planId: number | null, enabled = true) {
  const sub = useSessionSub()
  return useQuery({
    queryKey: queryKeys.planReview(sub, planId),
    enabled: enabled && !!sub && planId !== null,
    retry: retryUnlessFinal,
    queryFn: ({ signal }) => reviewService.getPlanReview(planId as number, signal),
  })
}

/** 이 판의 돌아보기 바뀜(P18 · P19)이 아직 보낼 목록에 남았는지 */
export function useReviewPending(planId: number | null): boolean {
  const items = useOutboxItems()
  return useMemo(
    () => planId !== null && items.some((x) => x.planId === planId && (x.kind === 'blankFill' || x.kind === 'reflection')),
    [items, planId],
  )
}

/**
 * P20 판 결과. 돌아보기 바뀜이 보낼 목록에 남아 있으면 다 보낸 뒤 부름 (그래야 나만의 기준이 함께 옴)
 */
export function usePlanResult(planId: number | null, options: { waitForPending?: boolean } = {}) {
  const sub = useSessionSub()
  const pending = useReviewPending(planId)
  const waiting = !!options.waitForPending && pending
  const query = useQuery({
    queryKey: queryKeys.planResult(sub, planId),
    enabled: !!sub && planId !== null && !waiting,
    retry: retryUnlessFinal,
    queryFn: ({ signal }) => reviewService.getPlanResult(planId as number, signal),
  })
  return { ...query, waitingForPending: waiting }
}

/** 15 · 16 답을 보낼 목록에 넣음 (기기 먼저) */
export function useReviewActions() {
  const sub = useSessionSub()

  const fillBlanks = useCallback(
    async (planId: number, body: BlankFillRequest) => {
      if (!sub) return null
      const item = await addOutboxItem(sub, { kind: 'blankFill', planId, body })
      void flushOutbox()
      return item
    },
    [sub],
  )

  const recordReflection = useCallback(
    async (planId: number, body: ReflectionRequest) => {
      if (!sub) return null
      const item = await addOutboxItem(sub, { kind: 'reflection', planId, body })
      // 넘어가기 · 물을 것 없는 판의 빈 답은 답을 보낸 것이 아님
      if (hasReflectionAnswer(body)) track({ name: 'review_complete', params: {} })
      void flushOutbox()
      return item
    },
    [sub],
  )

  return { fillBlanks, recordReflection }
}

/**
 * P21 판 결과 고치기 (응답을 기다림, 보낼 목록 아님). 멱등 키는 같은 고침이 끝날 때까지 그대로 (끊겨서 다시 눌러도 한 번만 반영)
 * - 받으면 결과(P20)에 새 숫자·기준·완주를 바로 얹고, 오늘 값(P01)·돌아보기(P17)는 다시 받게 함
 */
export function useCorrectPlanResult() {
  const sub = useSessionSub()
  const queryClient = useQueryClient()
  const keyRef = useRef<{ sig: string; key: string } | null>(null)
  return useMutation({
    mutationFn: ({ planId, body }: { planId: number; body: ResultCorrectionRequest }) => {
      const sig = `${planId}:${body.containerId}:${body.newStatus}`
      if (keyRef.current?.sig !== sig) keyRef.current = { sig, key: newIdempotencyKey() }
      return reviewService.correctPlanResult(planId, body, keyRef.current.key)
    },
    onSuccess: (res, { planId }) => {
      keyRef.current = null
      queryClient.setQueryData(queryKeys.planResult(sub, planId), (old: PrepJson<'getPlanResult'> | undefined) =>
        old ? { ...old, numbers: res.numbers, personalStandard: res.personalStandard, challengeCompleted: res.challengeCompleted ?? null } : old,
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.planResult(sub, planId) })
      void queryClient.invalidateQueries({ queryKey: ['planReview'] })
      void queryClient.invalidateQueries({ queryKey: queryKeys.today(sub) })
      void queryClient.invalidateQueries({ queryKey: ['calendar'] })
      void queryClient.invalidateQueries({ queryKey: ['calendarDay'] })
      invalidateChallengeViews(queryClient)
    },
  })
}

/** P22 다음 판까지 일수. 받은 뒤 오늘 값(P01)을 다시 받음 (10 상태 C 예정일) */
export function useSetNextSchedule() {
  const sub = useSessionSub()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ planId, days }: { planId: number; days: number }) => reviewService.setNextSchedule(planId, { days }),
    onSuccess: (_data, { planId, days }) => {
      track({ name: 'next_plan_set', params: { days } })
      void queryClient.invalidateQueries({ queryKey: queryKeys.today(sub) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.planResult(sub, planId) })
    },
  })
}

/** P15 알림 동의 (받음이면 기기 토큰 필수, 결정 D-25: 토큰 없으면 부르지 않음) */
export function useNotificationConsent() {
  const sub = useSessionSub()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: PrepBody<'setNotificationConsent'>) => reviewService.setNotificationConsent(body),
    onSuccess: (_data, { accepted }) => {
      track({ name: 'notification_consent', params: { accepted: accepted ? 'yes' : 'no' } })
      void queryClient.invalidateQueries({ queryKey: queryKeys.today(sub) })
    },
  })
}

/** P16 탈퇴 (204). 기기 정리는 부르는 쪽(22)이 함 */
export function useWithdraw() {
  return useMutation({
    mutationFn: () => reviewService.withdrawMember(),
    onSuccess: () => track({ name: 'account_withdraw', params: {} }),
  })
}

/**
 * 18 "새 판 짜기"로 온 02에서 뒤로 (결정 D-23 · D-45)
 * - 02로 갈 때는 P22를 부르지 않음. 판을 짜지 않고 뒤로 나가면 그때 기본 일수(P20 defaultDays, 오늘부터 셈)로 정하고 10으로
 *   18 닫기와 같은 변환(M2): 보낼 days = 기본 일수 + 지난 날 수(18에서 넘겨받은 elapsedDays)
 * - 18 닫기와 같은 규칙(D-45): 기본 일수가 화면 범위 밖이면 P22를 부르지 않고 정하지 않은 채 10
 * - P22가 400 OUT_OF_RANGE context.minDays로 거절하면(그사이 날이 바뀜) 역시 정하지 않은 채 10
 * - 18에서 오지 않았으면 undefined (02의 원래 뒤로)
 */
export function useBackFromReviewNewPlan(state: unknown): (() => void) | undefined {
  const setNext = useSetNextSchedule()
  const navigate = useNavigate()
  const { toast } = useFeedback()
  const s = (state ?? {}) as {
    from?: string
    endedPlanId?: number
    defaultDays?: number | null
    minDays?: number | null
    elapsedDays?: number | null
  }
  if (s.from !== 'review' || typeof s.endedPlanId !== 'number' || typeof s.defaultDays !== 'number') return undefined
  const planId = s.endedPlanId
  const elapsed = typeof s.elapsedDays === 'number' ? s.elapsedDays : 0
  const rule = nextDaysRuleOf(s.defaultDays, typeof s.minDays === 'number' ? s.minDays : null, null, elapsed)
  const goToday = () => navigate(PATHS.today, { replace: true, state: { navDir: 'back' } })
  return () => {
    if (setNext.isPending) return
    if (rule.dismissDays === null) {
      goToday()
      return
    }
    setNext.mutate(
      { planId, days: rule.dismissDays },
      {
        onSuccess: (res) => {
          toast(`다음 판은 ${formatDate(res.scheduledDate)}이에요`)
          goToday()
        },
        onError: (e) => {
          if (minDaysFromError(e) !== null) {
            goToday()
            return
          }
          toast(e instanceof ApiError && e.status !== 0 ? e.message : '연결을 확인한 뒤 다시 눌러 주세요')
        },
      },
    )
  }
}
