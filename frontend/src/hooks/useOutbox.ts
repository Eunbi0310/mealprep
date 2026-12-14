import { useMemo, useSyncExternalStore } from 'react'
import { getOutboxSnapshot, staleCount, subscribeOutbox } from '@/services/outbox/outboxStore'
import type { OutboxItem } from '@/services/outbox/types'

/** 보낼 목록 (기기에 먼저 남기고 아직 못 보낸 건, 누른 차례) */
export function useOutboxItems(): readonly OutboxItem[] {
  return useSyncExternalStore(subscribeOutbox, getOutboxSnapshot, getOutboxSnapshot)
}

/** 오래 못 보낸 체크 수 (10 상태 D 칩, 13 통 줄 "보내는 중"은 통마다 따로) */
export function useStaleOutboxCount(): number {
  const items = useOutboxItems()
  return useMemo(() => staleCount(items), [items])
}

/** 통마다 아직 못 보낸 체크가 있는지 */
export function usePendingContainerIds(planId: number | null | undefined): ReadonlySet<number> {
  const items = useOutboxItems()
  return useMemo(
    () =>
      new Set(items.filter((x) => x.kind === 'statusChange' && x.planId === planId).map((x) => (x.kind === 'statusChange' ? x.containerId : 0))),
    [items, planId],
  )
}
