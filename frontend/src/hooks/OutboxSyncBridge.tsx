/**
 * 보낼 목록과 화면을 잇는 부품 (App에 한 번 놓음, 화면 없음)
 * - 앱을 열면 기기 보낼 목록을 읽고 보내기 시작 (online · 화면 다시 보임 때도)
 * - 받음: 서버 값으로 오늘 화면 값을 맞추고 기기 사본에 씀
 * - 거절(400·404·409): 서버 값을 다시 불러 되돌리고 서버 문구로 알림 띠
 * - 401: 보관하고 "다시 로그인해 주세요" + "다시 로그인" 단추 (누르면 이 기기 로그인만 지우고 01 다시 로그인, 보낼 목록은 그대로, M6)
 * - 화면 조회(TanStack Query)가 401이면 같은 문구로 한 번 알림 (로그인 풀림 · 탈퇴 뒤 남은 토큰. 진입점 401 본문
 *   {"message":"Unauthorized"}도 errors.ts에서 UNAUTHORIZED로 맞춰 옴)
 * - 판 짜기 쪽 조회(P03 안내 · P04 · P05 달력)의 MEMBER_NOT_FOUND는 뺌: 로그인만 하고 P06 전인 새 계정의 정상 상태
 *   (다시 로그인한 새 계정은 02로 감, uiux 4-4). P03은 D-42로 서버가 200을 주게 바뀌어 남겨도 동작 같음.
 *   탈퇴 뒤 남은 토큰은 P01(10 · 13 · 20 · 21)과 P06에서 걸림 (D-43)
 * - 판 상태 맞추기 (GAP-13): 오늘 값(P01)의 판 상태가 바뀌거나(판 끝 · 시작) 받아 둔 P03 진행 중 판과 어긋나면
 *   판 짜기 쪽 조회(P03 · 달력)를 새로 받게 함. 보낸 바뀜을 서버가 받을 때마다(마지막 통 체크로 판이 끝날 수 있음)
 *   무효 표시만 함 (화면에 있는 조회를 끼니 체크마다 다시 부르지 않음)
 */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useFeedback } from '@/components/common/feedbackContext'
import { mergeApplied } from '@/domain/plan/serverMerge'
import { standardChangeOf } from '@/domain/review/review'
import type { PlanGuideResponse, TodayResponse } from '@/domain/plan/types'
import { ApiError, CLIENT_ERROR_MESSAGES } from '@/services/api/errors'
import { savePlanCopy } from '@/services/device/planCopy'
import { saveReviewDraft } from '@/services/device/reviewDraft'
import { syncChallengePhotos } from '@/services/challenge/photoSync'
import { loadOutbox } from '@/services/outbox/outboxStore'
import { setOutboxHandlers, startOutboxSync } from '@/services/outbox/outboxSync'
import { emitOutboxRejected } from '@/services/outbox/rejections'
import { guideDisagrees, invalidatePlanState, planStateKeyOf } from './planStateSync'
import { invalidateChallengeViews } from './useChallenge'
import { reloginToastOptions } from './useRelogin'
import { queryKeys } from './queryKeys'
import { useSessionSub } from './useSession'

/** 같은 401 알림을 연달아 띄우지 않는 간격 (여러 조회가 한꺼번에 401일 때 한 번만) */
const UNAUTHORIZED_TOAST_GAP_MS = 10_000
/** 회원 없음(MEMBER_NOT_FOUND)이 정상인 판 짜기 쪽 조회 열쇠 (queryKeys 첫 칸) */
const PLAN_SETUP_QUERIES: ReadonlySet<string> = new Set(['planGuide', 'calendar', 'calendarDay'])

export function OutboxSyncBridge() {
  const queryClient = useQueryClient()
  const { toast } = useFeedback()
  const sub = useSessionSub()

  useEffect(() => {
    let lastShown = 0
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error') return
      const error = event.action.error
      if (!(error instanceof ApiError) || error.status !== 401) return
      if (error.code === 'MEMBER_NOT_FOUND' && PLAN_SETUP_QUERIES.has(String(event.query.queryKey[0]))) return
      const now = Date.now()
      if (now - lastShown < UNAUTHORIZED_TOAST_GAP_MS) return
      lastShown = now
      toast(error.message || CLIENT_ERROR_MESSAGES.UNAUTHORIZED, reloginToastOptions())
    })
  }, [queryClient, toast])

  useEffect(() => {
    /** 오늘 값 조회(사용자별)마다 마지막으로 본 판 상태 열쇠 */
    const seen = new Map<string, string>()
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return
      const { queryKey, queryHash, state } = event.query
      if (queryKey[0] !== 'today' || !state.data) return
      const today = state.data as TodayResponse
      const next = planStateKeyOf(today)
      const before = seen.get(queryHash)
      seen.set(queryHash, next)
      const changed = before !== undefined && before !== next
      const guide = queryClient.getQueryData<PlanGuideResponse>(queryKeys.planGuide((queryKey[1] as string | null) ?? null))
      if (changed || guideDisagrees(guide, today)) invalidatePlanState(queryClient)
    })
  }, [queryClient])

  // 연결된 판의 먹음 통에 반 사진이 없고 이 기기에 그 통 사진이 있으면 자동으로 올림 (H-1):
  // 오늘 값을 새로 받을 때(앱 열기 · 오늘 화면 · 챌린지 만들기/참여 직후) + 인터넷이 다시 연결됐을 때
  useEffect(() => {
    if (!sub) return
    const key = queryKeys.today(sub)
    const run = (force: boolean) => {
      void syncChallengePhotos({ sub, force, getToday: () => queryClient.getQueryData<TodayResponse>(key) ?? null }).then((n) => {
        if (n > 0) {
          void queryClient.invalidateQueries({ queryKey: key })
          invalidateChallengeViews(queryClient)
        }
      })
    }
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return
      const { queryKey } = event.query
      if (queryKey[0] === 'today' && queryKey[1] === sub) run(false)
    })
    const onOnline = () => {
      // 연결이 돌아오면 오늘 값부터 새로 받고, 이미 있는 값으로도 바로 시도
      void queryClient.invalidateQueries({ queryKey: key })
      run(true)
    }
    window.addEventListener('online', onOnline)
    run(false)
    return () => {
      unsubscribe()
      window.removeEventListener('online', onOnline)
    }
  }, [queryClient, sub])

  useEffect(() => {
    if (!sub) return
    const key = queryKeys.today(sub)
    const refetchToday = () => void queryClient.invalidateQueries({ queryKey: key })
    setOutboxHandlers({
      onApplied(item, response) {
        // 서버 판 상태가 바뀌었을 수 있음 (마지막 통 체크 → 판 끝, 돌아보기 → 나만의 기준). 다음에 열 때 새로 받음
        invalidatePlanState(queryClient, { refetchType: 'none' })
        // 먹음 · 되돌림은 반 화면 · 사진 · 달력에도 닿음 (H-1)
        if (item.kind === 'statusChange' || item.kind === 'bulkStatusChange') invalidateChallengeViews(queryClient)
        // 판 끝 돌아보기를 서버가 받으면 돌아보기·결과(P17 · P20)를 서버 값으로 다시 받음
        if (item.kind === 'blankFill' || item.kind === 'reflection') {
          // 까닭 · 양 답의 응답(정해짐·고쳐짐)은 17 나만의 기준 카드 제목에 씀 (m-7). P20에는 없는 값
          const change = item.kind === 'reflection' ? standardChangeOf(response) : null
          if (change) saveReviewDraft(item.planId, { standardChange: change })
          void queryClient.invalidateQueries({ queryKey: ['planReview'] })
          void queryClient.invalidateQueries({ queryKey: ['planResult'] })
        }
        const current = queryClient.getQueryData<TodayResponse>(key) ?? queryClient.getQueryData<TodayResponse>(queryKeys.planCopy(sub))
        if (!current) return refetchToday()
        const merged = mergeApplied(current, item, response)
        if (merged.refetch) return refetchToday()
        queryClient.setQueryData(key, merged.today)
        void savePlanCopy(sub, merged.today)
      },
      onRejected(item, error) {
        refetchToday()
        if (emitOutboxRejected(item, error)) return
        toast(error.message || CLIENT_ERROR_MESSAGES.UNKNOWN_ERROR)
      },
      onHeld(error) {
        toast(error.message || CLIENT_ERROR_MESSAGES.UNAUTHORIZED, reloginToastOptions())
      },
    })
    let stop: (() => void) | null = null
    let cancelled = false
    void loadOutbox(sub).then(() => {
      if (!cancelled) stop = startOutboxSync()
    })
    return () => {
      cancelled = true
      stop?.()
      setOutboxHandlers(null)
    }
  }, [queryClient, sub, toast])

  return null
}
