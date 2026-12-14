/**
 * 10 "방금 먹은 통" 줄 (uiux 4-10 상태 A-2 · G)
 * - 오늘 체크한 통 가운데 가장 나중 통이 먹음이면 그 통. 그날 자정까지, 또는 다음 통을 체크할 때까지 보임
 * - 못 먹음 · 상해서 버림 통에는 사진 단추가 없음 (PRD 8.8)
 */
import type { SnapshotContainer } from '@/domain/plan/types'

export function justEatenOf(containers: readonly SnapshotContainer[], todayIso: string): SnapshotContainer | null {
  const checkedToday = containers
    .filter((c) => c.status !== 'UNDECIDED' && c.checkedDate === todayIso)
    .sort((a, b) => b.containerId - a.containerId)
  const last = checkedToday[0]
  return last && last.status === 'EATEN' ? last : null
}
