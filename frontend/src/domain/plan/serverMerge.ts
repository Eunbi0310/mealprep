/**
 * 보낸 바뀜을 서버가 받았을 때 기기 사본을 서버 값으로 맞춤 (HL 6.6 "2xx → 서버 값으로 맞춤")
 * - 처음 반영(alreadyApplied=false): 보낸 값이 곧 서버 값 → 그 바뀜을 사본에 남김
 *   P10은 응답의 통 목록(서버가 정한 통 번호)으로 바꿈
 * - 이미 반영(true) · 다른 판 · 통 수가 맞지 않음: 서버 값이 다를 수 있어 P01을 다시 부름 (refetch)
 */
import { overlayToday } from './planView'
import type {
  BlankFillResponse,
  BulkStatusChangeResponse,
  ContainersResponse,
  PendingChange,
  ReflectionResponse,
  StatusChangeResponse,
  TodayResponse,
} from './types'

export interface MergeResult {
  today: TodayResponse
  refetch: boolean
}

export function mergeApplied(
  today: TodayResponse,
  change: PendingChange,
  response: StatusChangeResponse | ContainersResponse | BlankFillResponse | ReflectionResponse | BulkStatusChangeResponse,
): MergeResult {
  if (!today.plan || today.plan.planId !== change.planId || response.alreadyApplied) return { today, refetch: true }
  if (change.kind !== 'adjustCount') return { today: overlayToday(today, [change]), refetch: false }
  const res = response as ContainersResponse
  if (!Array.isArray(res.containers) || res.containers.length !== change.body.containerCount) return { today, refetch: true }
  const before = new Map(today.plan.containers.map((c) => [c.containerId, c]))
  const containers = res.containers.map((c) => {
    const old = before.get(c.containerId)
    return {
      containerId: c.containerId,
      mealDayOrder: c.mealDayOrder,
      status: c.status,
      menu: c.menu ?? null,
      checkedDate: old && old.status === c.status ? old.checkedDate : null,
      challengePhotoId: old && old.status === c.status ? (old.challengePhotoId ?? null) : null,
    }
  })
  return { today: overlayToday({ ...today, plan: { ...today.plan, containers } }, []), refetch: false }
}
