/**
 * 끼니 체크·통 수 고치기 (기기 먼저 저장 → 화면 바로 바뀜 → 보낼 목록이 보냄, UFR-PREP-220)
 * - 화면은 이 훅만 부르고 API 층을 직접 부르지 않음 (가이드 주의사항)
 * - 끼니 체크 이벤트도 여기서 보냄: 기기에 남긴 때 한 번. 되돌리기는 meal_check_undo, "안 정함"으로 돌리기는 보내지 않음
 * - 되돌리기 = 앞 상태로 "고침"(CORRECTION) 한 건을 더 보냄 (나중에 누른 것이 이김, P11 규칙 1-1)
 */
import { useCallback } from 'react'
import type { ContainerStatus, StatusChangeRequest } from '@/domain/plan/types'
import type { CheckPlace, MealCheckParams } from '@/services/analytics/events'
import { secondsToCheck, track } from '@/services/analytics/track'
import { addOutboxItem } from '@/services/outbox/outboxStore'
import { flushOutbox } from '@/services/outbox/outboxSync'
import type { OutboxItem } from '@/services/outbox/types'
import { kstDateTime } from '@/utils/kstDate'
import { useSessionSub } from './useSession'

export interface ChangeStatusInput {
  planId: number
  containerId: number
  newStatus: ContainerStatus
  /** AT_THE_TIME 그때 체크(10 · 11), CORRECTION 고침(13 · 되돌리기) */
  method: StatusChangeRequest['method']
  /** 화면 열린 시각 (걸린 초 지표, NFR-P1). 10에서만 */
  screenOpenedAt?: string | null
  /** 누른 화면 (이벤트 값) */
  place: CheckPlace
  /** 알림 띠 "되돌리기"로 부름 */
  undo?: boolean
}

const CHECK_STATUS: Record<Exclude<ContainerStatus, 'UNDECIDED'>, MealCheckParams['status']> = {
  EATEN: 'eaten',
  NOT_EATEN: 'not_eaten',
  DISCARDED_SPOILED: 'discarded',
}

function trackChange(input: ChangeStatusInput, pressedAt: string): void {
  if (input.undo) {
    track({ name: 'meal_check_undo', params: { place: input.place } })
    return
  }
  if (input.newStatus === 'UNDECIDED') return
  track({
    name: 'meal_check',
    params: {
      status: CHECK_STATUS[input.newStatus],
      check_method: input.method === 'AT_THE_TIME' ? 'at_the_time' : 'correction',
      with_photo: 'no',
      place: input.place,
      ...secondsToCheck(input.screenOpenedAt, pressedAt),
    },
  })
}

export function useContainerActions() {
  const sub = useSessionSub()

  const changeStatus = useCallback(
    async (input: ChangeStatusInput): Promise<OutboxItem | null> => {
      if (!sub) return null
      const pressedAt = kstDateTime()
      const body: StatusChangeRequest = {
        newStatus: input.newStatus,
        method: input.method,
        swapped: false,
        openedGuideId: null,
        pressedAt,
        screenOpenedAt: input.screenOpenedAt ?? null,
      }
      const item = await addOutboxItem(sub, { kind: 'statusChange', planId: input.planId, containerId: input.containerId, body })
      trackChange(input, pressedAt)
      void flushOutbox()
      return item
    },
    [sub],
  )

  const adjustCount = useCallback(
    async (planId: number, containerCount: number): Promise<OutboxItem | null> => {
      if (!sub) return null
      const item = await addOutboxItem(sub, { kind: 'adjustCount', planId, body: { containerCount } })
      void flushOutbox()
      return item
    },
    [sub],
  )

  /** 밀린 체크 한 번에 하기 (P12): 요청 하나 = 보낼 목록 한 건. 방법은 늘 "그때" (서버 규칙) */
  const bulkChange = useCallback(
    async (planId: number, picks: ReadonlyArray<{ containerId: number; newStatus: Exclude<ContainerStatus, 'UNDECIDED'> }>): Promise<OutboxItem | null> => {
      if (!sub || picks.length === 0) return null
      const pressedAt = kstDateTime()
      const item = await addOutboxItem(sub, {
        kind: 'bulkStatusChange',
        planId,
        body: { changes: picks.map((p) => ({ containerId: p.containerId, newStatus: p.newStatus, pressedAt })) },
      })
      for (const p of picks) {
        track({
          name: 'meal_check',
          params: { status: CHECK_STATUS[p.newStatus], check_method: 'correction', with_photo: 'no', place: 'today' },
        })
      }
      void flushOutbox()
      return item
    },
    [sub],
  )

  return { changeStatus, adjustCount, bulkChange }
}
