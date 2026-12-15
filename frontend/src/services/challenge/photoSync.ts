/**
 * 기기 사진 → 반 사진 자동 올리기 (H-1)
 * - 한 번에 한 통씩 차례로 (사슬로 이어 동시에 두 번 돌지 않음)
 * - 한 번 올린 통은 이 실행 동안 다시 올리지 않음 (done). 먹음+사진 창이 올린 통도 같은 표(markUploaded)
 * - 실패는 체크를 막지 않음. 연결 끊김·5xx·429·401은 다음 기회에 다시(같은 통은 30초 쉬었다, force면 바로)
 * - 서버가 4xx로 거절한 통(사진 모양 · 판 상태 등)은 이번 실행 동안 자동 재시도를 멈추고, "반에 사진 올리기" 줄에서
 *   사용자가 다른 사진으로 올리게 함 (isAutoRejected · subscribeRejected)
 * - 다른 회원 사진은 uploadCandidatesOf가 걸러서 여기엔 오지 않음
 */
import { uploadCandidatesOf } from '@/domain/challenge/photoSync'
import type { TodayResponse } from '@/domain/plan/types'
import { challengeService } from '@/services/api/challengeService'
import { listPhotos } from '@/services/device/photoStore'
import { photoKey } from '@/services/device/photoStore'
import { ApiError } from '@/services/api/errors'
import { kstDateTime } from '@/utils/kstDate'

const RETRY_GAP_MS = 30_000
const done = new Set<string>()
const failedAt = new Map<string, number>()
const rejected = new Set<string>()
const rejectedListeners = new Set<() => void>()
let rejectedVersion = 0
let chain: Promise<unknown> = Promise.resolve()

function emitRejected(): void {
  rejectedVersion += 1
  for (const fn of rejectedListeners) fn()
}

export function subscribeRejected(fn: () => void): () => void {
  rejectedListeners.add(fn)
  return () => {
    rejectedListeners.delete(fn)
  }
}

/** useSyncExternalStore용 값: 거절 목록이 바뀔 때마다 커짐 */
export function rejectedSnapshot(): number {
  return rejectedVersion
}

/** 서버가 이 통의 자동 올리기를 4xx로 거절했는가 (이번 실행 동안) */
export function isAutoRejected(sub: string, planId: number, containerId: number): boolean {
  return rejected.has(photoKey(sub, planId, containerId))
}

/** 다시 시도해도 같은 답일 4xx인가 (401은 로그인 갱신 중일 수 있고, 408 · 429는 잠시 뒤 되므로 제외) */
function isFinalRejection(e: unknown): boolean {
  return e instanceof ApiError && e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status)
}

/** 기기 저장소에서 꺼낸 값을 올릴 수 있는 Blob으로 (저장소 구현에 따라 Blob 모양만 같은 값이 올 수 있음) */
function asBlob(value: Blob): Blob {
  return value instanceof Blob ? value : new Blob([value as unknown as BlobPart], { type: 'image/jpeg' })
}

export function markUploaded(sub: string, planId: number, containerId: number): void {
  const key = photoKey(sub, planId, containerId)
  done.add(key)
  if (rejected.delete(key)) emitRejected()
}

export function resetPhotoSync(): void {
  done.clear()
  failedAt.clear()
  rejected.clear()
  emitRejected()
  chain = Promise.resolve()
}

export interface SyncOptions {
  sub: string
  /** 매번 가장 새 오늘 값을 읽음 (차례를 기다리는 사이 바뀔 수 있음) */
  getToday: () => TodayResponse | null
  /** 인터넷이 다시 연결됐을 때처럼 쉬는 시간 없이 바로 */
  force?: boolean
  now?: () => number
}

/** 올린 통 수를 돌려줌. 올릴 게 없거나 끊겨 있으면 0 */
export function syncChallengePhotos(opts: SyncOptions): Promise<number> {
  const run = chain.then(() => doSync(opts))
  chain = run.catch(() => 0)
  return run
}

async function doSync({ sub, getToday, force = false, now = Date.now }: SyncOptions): Promise<number> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0
  const first = getToday()
  if (!first?.plan) return 0
  let records
  try {
    records = await listPhotos(sub, first.plan.planId)
  } catch {
    return 0
  }
  let uploaded = 0
  const tried = new Set<string>()
  for (;;) {
    const today = getToday()
    const next = uploadCandidatesOf(today, records, sub).find((c) => {
      const key = photoKey(sub, c.planId, c.containerId)
      if (done.has(key) || tried.has(key) || rejected.has(key)) return false
      const failed = failedAt.get(key)
      return force || failed === undefined || now() - failed >= RETRY_GAP_MS
    })
    if (!next) break
    const key = photoKey(sub, next.planId, next.containerId)
    tried.add(key)
    try {
      await challengeService.checkEatenWithPhoto(next.planId, next.containerId, {
        photo: asBlob(next.record.blob),
        method: 'CORRECTION',
        pressedAt: kstDateTime(),
      })
      done.add(key)
      failedAt.delete(key)
      uploaded += 1
    } catch (e) {
      if (isFinalRejection(e)) {
        rejected.add(key)
        emitRejected()
        continue
      }
      failedAt.set(key, now())
      // 끊겼으면 나머지도 안 됨. 서버 거절이면 다음 통으로
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break
    }
  }
  return uploaded
}
