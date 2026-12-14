/**
 * 서버가 거절한 보낼 목록 건을 화면에 알림 (HL 6.6 "400·404·409 → 서버 값으로 되돌림 + 안내")
 * - 기본 안내는 OutboxSyncBridge의 알림 띠. 화면이 따로 다루면(예: 10 오늘이 409 ALL_CONTAINERS_CHECKED에
 *   12 아래 창을 바로 띄움, uiux 4-10 상태 E) 듣는 쪽이 true를 돌려 알림 띠를 건너뜀
 */
import type { ApiError } from '@/services/api/errors'
import type { OutboxItem } from './types'

export type RejectionListener = (item: OutboxItem, error: ApiError) => boolean

const listeners = new Set<RejectionListener>()

/** 거절 듣기. 돌려준 함수로 뗌 */
export function onOutboxRejected(listener: RejectionListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 거절을 알림. 한 듣는 쪽이라도 다뤘으면 true */
export function emitOutboxRejected(item: OutboxItem, error: ApiError): boolean {
  let handled = false
  for (const listener of listeners) {
    if (listener(item, error)) handled = true
  }
  return handled
}
