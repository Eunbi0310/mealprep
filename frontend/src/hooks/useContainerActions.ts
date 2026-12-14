/**
 * 끼니 체크·통 수 고치기 (기기 먼저 저장 → 화면 바로 바뀜 → 보낼 목록이 보냄, UFR-PREP-220)
 * - 화면은 이 훅만 부르고 API 층을 직접 부르지 않음 (가이드 주의사항)
 * - 되돌리기 = 앞 상태로 "고침"(CORRECTION) 한 건을 더 보냄 (나중에 누른 것이 이김, P11 규칙 1-1)
 */
import { useCallback } from 'react'
import type { ContainerStatus, StatusChangeRequest } from '@/domain/plan/types'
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
}

export function useContainerActions() {
  const sub = useSessionSub()

  const changeStatus = useCallback(
    async (input: ChangeStatusInput): Promise<OutboxItem | null> => {
      if (!sub) return null
      const body: StatusChangeRequest = {
        newStatus: input.newStatus,
        method: input.method,
        swapped: false,
        openedGuideId: null,
        pressedAt: kstDateTime(),
        screenOpenedAt: input.screenOpenedAt ?? null,
      }
      const item = await addOutboxItem(sub, { kind: 'statusChange', planId: input.planId, containerId: input.containerId, body })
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

  return { changeStatus, adjustCount }
}
