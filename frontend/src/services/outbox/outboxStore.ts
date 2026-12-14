/**
 * 보낼 목록 저장 (기기 먼저 저장, HL 6.6)
 * - 메모리 거울(mirror)을 먼저 바꾸고 IndexedDB에 씀 → 화면은 저장을 기다리지 않고 1초 안에 바뀜
 * - 앱을 열면 IndexedDB에서 거울을 다시 채움 (loadOutbox)
 * - 화면은 useSyncExternalStore(subscribeOutbox, getOutboxSnapshot)로 거울을 봄
 */
import type { PendingChange } from '@/domain/plan/types'
import { deviceDb } from '@/services/device/db'
import { OUTBOX_STALE_MS } from './config'
import { OUTBOX_SCHEMA_VERSION, type OutboxItem } from './types'

const EMPTY: readonly OutboxItem[] = Object.freeze([])
let mirror: readonly OutboxItem[] = EMPTY
let loadedSub: string | null = null
let lastSeq = 0
const listeners = new Set<() => void>()
let persistAsked = false

function publish(next: readonly OutboxItem[]): void {
  mirror = next.length ? next : EMPTY
  listeners.forEach((fn) => fn())
}

export function subscribeOutbox(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** 지금 사용자 보낼 목록 (누른 차례) */
export function getOutboxSnapshot(): readonly OutboxItem[] {
  return mirror
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID()
}

function nextSeq(): number {
  lastSeq = Math.max(lastSeq + 1, Date.now() * 1000)
  return lastSeq
}

/** 그 사용자의 보낼 목록을 IndexedDB에서 읽어 거울을 채움 (같은 사용자로 이미 읽었으면 그대로) */
export async function loadOutbox(sub: string): Promise<readonly OutboxItem[]> {
  if (loadedSub === sub) return mirror
  const db = await deviceDb()
  let items: OutboxItem[] = []
  if (db) {
    try {
      items = await db.getAllFromIndex('outbox', 'bySub', sub)
    } catch {
      items = []
    }
  }
  items = items.filter((x) => x.schemaVersion === OUTBOX_SCHEMA_VERSION).sort((a, b) => a.seq - b.seq)
  lastSeq = items.reduce((m, x) => Math.max(m, x.seq), lastSeq)
  loadedSub = sub
  publish(items)
  return mirror
}

/** 첫 체크 때 한 번 저장소 오래 두기 요청 (홈 화면 추가 안 한 사파리 대비, HL 6.1.3 3번) */
function askPersistOnce(): void {
  if (persistAsked) return
  persistAsked = true
  void navigator.storage?.persist?.().catch(() => false)
}

/** 보낼 목록에 한 건 더함. 거울을 먼저 바꾸고 IndexedDB에 씀 */
export async function addOutboxItem(sub: string, change: PendingChange): Promise<OutboxItem> {
  if (loadedSub !== sub) await loadOutbox(sub)
  const item: OutboxItem = {
    ...change,
    key: newIdempotencyKey(),
    seq: nextSeq(),
    sub,
    createdAt: new Date().toISOString(),
    schemaVersion: OUTBOX_SCHEMA_VERSION,
  }
  publish([...mirror, item])
  askPersistOnce()
  const db = await deviceDb()
  if (db) {
    try {
      await db.put('outbox', item)
    } catch {
      // 저장 공간이 모자라도 이번 실행 동안은 메모리에서 보냄
    }
  }
  return item
}

export async function removeOutboxItem(key: string): Promise<void> {
  publish(mirror.filter((x) => x.key !== key))
  const db = await deviceDb()
  if (db) {
    try {
      await db.delete('outbox', key)
    } catch {
      // 지우기 실패는 다음 실행 때 같은 멱등 키로 다시 보내 서버가 "이미 반영됨"으로 답함
    }
  }
}

/** 오래 못 보낸 건 수 (가장 오래된 건이 기준 시간을 넘으면 10 상태 D 칩) */
export function staleCount(items: readonly OutboxItem[], now: number = Date.now()): number {
  return items.filter((x) => now - Date.parse(x.createdAt) >= OUTBOX_STALE_MS).length
}

/** 시험·로그아웃 뒤 거울을 비움 (IndexedDB는 건드리지 않음) */
export function resetOutboxMirror(): void {
  loadedSub = null
  lastSeq = 0
  persistAsked = false
  publish(EMPTY)
}
