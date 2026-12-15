/**
 * 보낼 목록 보내기 (HL 6.6 응답별 처리)
 * | 응답 | 보낼 목록 | 화면 |
 * | 2xx (이미 반영됨 포함) | 그 건 지움 | 서버 값으로 맞춤 (onApplied) |
 * | 400·404·409 등 4xx | 그 건만 지우고 다음 건 | 서버 값으로 되돌림 + 안내 (onRejected) |
 * | 401 | 멈춤, 보관 (토큰 새로 받은 뒤 다시) | onHeld |
 * | 429·5xx·시간 초과·끊김 | 줄 전체 멈춤, 1 · 2 · 4 ··· 60초 뒤 다시 | 끊김과 같게 |
 * - 한 번에 한 건씩, 누른 차례대로, 처음 만든 멱등 키 그대로
 * - 보내는 때: 앱 열 때 · online 사건 · 화면이 다시 보일 때 · 다른 요청 성공 직후 · 새 건을 더한 직후
 * - 끊김 판정은 navigator.onLine이 아니라 요청 실패·시간 초과로 함
 */
import { ApiError } from '@/services/api/errors'
import { planCreationService } from '@/services/api/planCreation'
import { prepService } from '@/services/api/prepService'
import { reviewService } from '@/services/api/reviewService'
import type {
  BlankFillResponse,
  BulkStatusChangeResponse,
  ContainersResponse,
  ReflectionResponse,
  StatusChangeResponse,
} from '@/domain/plan/types'
import { getSessionSub } from '@/store/authSession'
import { OUTBOX_RETRY_BASE_MS, OUTBOX_RETRY_MAX_MS } from './config'
import { getOutboxSnapshot, loadOutbox, removeOutboxItem } from './outboxStore'
import type { OutboxItem } from './types'

export type SentResponse = StatusChangeResponse | ContainersResponse | BlankFillResponse | ReflectionResponse | BulkStatusChangeResponse

export interface OutboxHandlers {
  /** 서버가 받음 (그 건은 이미 목록에서 빠지는 중) */
  onApplied: (item: OutboxItem, response: SentResponse) => void
  /** 서버가 거절 (400·404·409 등). 서버 값으로 되돌리고 안내 */
  onRejected: (item: OutboxItem, error: ApiError) => void
  /** 401: 다시 로그인이 필요해 멈춤 */
  onHeld?: (error: ApiError) => void
}

let handlers: OutboxHandlers | null = null
let running: Promise<void> | null = null
let again = false
let retryTimer: number | undefined
let retryStep = 0

export function setOutboxHandlers(next: OutboxHandlers | null): void {
  handlers = next
}

/** 보낼 함수 (시험에서 바꿔 끼움) */
export type OutboxSender = (item: OutboxItem) => Promise<SentResponse>

const defaultSender: OutboxSender = (item) => {
  switch (item.kind) {
    case 'statusChange':
      return prepService.changeContainerStatus(item.planId, item.containerId, item.body, item.key)
    case 'adjustCount':
      return prepService.adjustContainerCount(item.planId, item.body, item.key)
    case 'recordContainers':
      return planCreationService.recordContainers(item.planId, item.body, item.key)
    case 'bulkStatusChange':
      return prepService.bulkChangeContainerStatus(item.planId, item.body, item.key)
    case 'blankFill':
      return reviewService.fillBlanks(item.planId, item.body, item.key)
    case 'reflection':
      return reviewService.recordReflection(item.planId, item.body, item.key)
  }
}

let sender: OutboxSender = defaultSender

export function setOutboxSender(next: OutboxSender | null): void {
  sender = next ?? defaultSender
}

export function retryDelayMs(step: number): number {
  return Math.min(OUTBOX_RETRY_MAX_MS, OUTBOX_RETRY_BASE_MS * 2 ** step)
}

function scheduleRetry(): void {
  window.clearTimeout(retryTimer)
  const delay = retryDelayMs(retryStep)
  retryStep += 1
  retryTimer = window.setTimeout(() => void flushOutbox(), delay)
}

type Outcome = 'next' | 'stop'

async function sendOne(item: OutboxItem): Promise<Outcome> {
  let response: SentResponse
  try {
    response = await sender(item)
  } catch (e) {
    const error =
      e instanceof ApiError
        ? e
        : new ApiError({ status: 0, code: 'UNKNOWN_ERROR', message: '', details: [], context: null, retryAfterSeconds: null })
    if (error.status === 401) {
      handlers?.onHeld?.(error)
      return 'stop'
    }
    if (error.isRetryable || error.status === 0) {
      scheduleRetry()
      return 'stop'
    }
    void removeOutboxItem(item.key)
    handlers?.onRejected(item, error)
    return 'next'
  }
  // 서버 값으로 맞춘 뒤 같은 틱에 목록에서 뺌 (화면이 한 번에 바뀜)
  handlers?.onApplied(item, response)
  void removeOutboxItem(item.key)
  retryStep = 0
  return 'next'
}

async function drain(): Promise<void> {
  const sub = getSessionSub()
  if (!sub) return
  await loadOutbox(sub)
  for (;;) {
    const item = getOutboxSnapshot().find((x) => x.sub === sub)
    if (!item) {
      retryStep = 0
      return
    }
    if ((await sendOne(item)) === 'stop') return
  }
}

/** 지금 보낼 수 있는 건을 차례대로 보냄 (이미 보내는 중이면 끝난 뒤 한 번 더) */
export function flushOutbox(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  window.clearTimeout(retryTimer)
  running = (async () => {
    try {
      do {
        again = false
        await drain()
      } while (again)
    } finally {
      running = null
    }
  })()
  return running
}

/** 보내는 때 걸기: 앱 열 때 · online · 화면이 다시 보일 때. 돌려준 함수로 뗌 */
export function startOutboxSync(): () => void {
  const onOnline = () => {
    retryStep = 0
    void flushOutbox()
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') void flushOutbox()
  }
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisible)
  void flushOutbox()
  return () => {
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisible)
    window.clearTimeout(retryTimer)
  }
}

/** 시험용: 상태 비움 */
export function resetOutboxSync(): void {
  window.clearTimeout(retryTimer)
  running = null
  again = false
  retryStep = 0
  handlers = null
  sender = defaultSender
}
