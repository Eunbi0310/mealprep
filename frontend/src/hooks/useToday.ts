/**
 * 오늘 화면 값 (P01) + 기기 판 사본 + 보낼 목록 얹기
 * - 화면 값 = (서버 응답 또는 기기 사본) 위에 못 보낸 바뀜을 차례대로 얹은 값 (기기 먼저 반영)
 * - 서버 응답을 받으면 기기 사본을 새로 쓰고, 보낼 목록을 바로 보냄 ("다른 요청 성공 직후", HL 6.6)
 * - 끊겨서 서버 값을 못 받으면 기기 사본으로 그림 (10 상태 D)
 */
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { overlayToday, reviewReadyOf, statsOf, todayPhaseOf, type PlanStats, type ReviewReady, type TodayPhase } from '@/domain/plan/planView'
import type { TodayResponse } from '@/domain/plan/types'
import { prepService } from '@/services/api/prepService'
import { loadPlanCopy, savePlanCopy } from '@/services/device/planCopy'
import { flushOutbox } from '@/services/outbox/outboxSync'
import { queryKeys } from './queryKeys'
import { useOutboxItems } from './useOutbox'
import { useKstToday, useSessionSub } from './useSession'

export interface TodayView {
  /** 화면에 그릴 값 (얹은 뒤). 아직 아무 값도 없으면 null */
  today: TodayResponse | null
  phase: TodayPhase | null
  stats: PlanStats | null
  review: ReviewReady | null
  todayIso: string
  /** 처음 불러오는 중 (기기 사본도 아직 없음) → 상태 F 뼈대 */
  isLoading: boolean
  /** 서버 값을 못 받았고 기기 사본도 없음 */
  isError: boolean
  /** 기기 사본으로 그리는 중 (서버 값 못 받음) */
  fromDevice: boolean
  refetch: () => void
}

export function useTodayQuery() {
  const sub = useSessionSub()
  return useQuery({
    queryKey: queryKeys.today(sub),
    enabled: !!sub,
    queryFn: async ({ signal }) => {
      const today = await prepService.getToday(signal)
      if (sub) await savePlanCopy(sub, today)
      void flushOutbox()
      return today
    },
  })
}

export function useTodayView(): TodayView {
  const sub = useSessionSub()
  const todayIso = useKstToday()
  const query = useTodayQuery()
  const copy = useQuery({
    queryKey: queryKeys.planCopy(sub),
    enabled: !!sub,
    queryFn: () => (sub ? loadPlanCopy(sub) : null),
    staleTime: Infinity,
    networkMode: 'always',
  })
  const pending = useOutboxItems()
  const base = query.data ?? copy.data ?? null
  const { refetch, isPending, isError, data } = query

  return useMemo<TodayView>(() => {
    const today = base ? overlayToday(base, pending) : null
    return {
      today,
      phase: today ? todayPhaseOf(today, todayIso) : null,
      stats: today?.plan ? statsOf(today.plan.containers) : null,
      review: today ? reviewReadyOf(today, todayIso) : null,
      todayIso,
      isLoading: !today && (isPending || (!!sub && copy.isPending)) && !isError,
      isError: !today && isError,
      fromDevice: !data && !!copy.data,
      refetch: () => void refetch(),
    }
  }, [base, pending, todayIso, isPending, isError, data, sub, copy.isPending, copy.data, refetch])
}
