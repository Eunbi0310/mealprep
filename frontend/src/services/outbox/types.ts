import type { PendingChange } from '@/domain/plan/types'

/** 보낼 목록 저장 모양 판 (모양이 바뀌면 옛 건을 옮긴 뒤 보냄, HL 6.6) */
export const OUTBOX_SCHEMA_VERSION = 1

/** 보낼 목록 한 건 = 기기에 먼저 남긴 바뀜 + 보낼 정보 */
export type OutboxItem = PendingChange & {
  /** 멱등 키 (처음 만든 키 그대로 다시 보냄) = 저장 열쇠 */
  key: string
  /** 누른 차례 (작은 것부터 보냄) */
  seq: number
  /** 만든 사람 (지금 로그인한 사람과 다르면 보내지 않음) */
  sub: string
  createdAt: string
  schemaVersion: number
}
