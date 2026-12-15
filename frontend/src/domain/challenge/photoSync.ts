/**
 * 연결된 판의 "먹음인데 반에 사진이 없는 통" 가리기 (H-1, 화면 값만 보는 순수 함수)
 * - 반에 올린 사진 번호는 오늘 값(P01) 통마다 challengePhotoId (없으면 null). 값이 아예 없으면(옛 서버) 모름 → 건드리지 않음
 * - 기기 사진이 있으면 자동으로 올림(UploadCandidate), 없으면 "반에 사진 올리기" 단추로(MissingPhoto)
 * - 다른 회원의 기기 사진(저장 열쇠의 sub가 다름)은 절대 후보에 넣지 않음
 */
import type { SnapshotContainer, TodayResponse } from '@/domain/plan/types'
import type { PhotoRecord } from '@/services/device/photoTypes'

export interface UploadCandidate {
  planId: number
  containerId: number
  record: PhotoRecord
}

/** 반 사진 번호: 숫자면 올라가 있음, null이면 없음, 값 자체가 없으면 undefined (옛 서버 · 기기 사본) → 건드리지 않음 */
export function challengePhotoIdOf(box: SnapshotContainer): number | null | undefined {
  return box.challengePhotoId
}

/** 챌린지에 연결된(참여 중) 판의 통 중 먹음 + 반 사진 없음 */
export function eatenWithoutClassPhoto(today: TodayResponse | null): SnapshotContainer[] {
  if (!today?.plan || today.challengePhotoRequired !== true) return []
  return today.plan.containers.filter((c) => c.status === 'EATEN' && challengePhotoIdOf(c) === null)
}

export function uploadCandidatesOf(today: TodayResponse | null, records: readonly PhotoRecord[], sub: string): UploadCandidate[] {
  if (!today?.plan) return []
  const planId = today.plan.planId
  const byContainer = new Map(records.filter((r) => r.sub === sub && r.planId === planId).map((r) => [r.containerId, r]))
  const out: UploadCandidate[] = []
  for (const box of eatenWithoutClassPhoto(today)) {
    const record = byContainer.get(box.containerId)
    if (record) out.push({ planId, containerId: box.containerId, record })
  }
  return out
}

/**
 * "반에 사진 올리기" 단추 대상: 기기에도 사진이 없는 통 + 서버가 자동 올리기를 4xx로 거절한 통
 * (거절된 통은 사용자가 다른 사진으로 올릴 수 있게 함)
 */
export function missingPhotosOf(
  today: TodayResponse | null,
  records: readonly PhotoRecord[],
  sub: string | null,
  rejectedIds: ReadonlySet<number> = new Set(),
): SnapshotContainer[] {
  if (!today?.plan || !sub) return []
  const planId = today.plan.planId
  const have = new Set(records.filter((r) => r.sub === sub && r.planId === planId).map((r) => r.containerId))
  return eatenWithoutClassPhoto(today).filter((c) => !have.has(c.containerId) || rejectedIds.has(c.containerId))
}
