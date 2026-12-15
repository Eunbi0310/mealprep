import { describe, expect, it } from 'vitest'
import type { SnapshotContainer, TodayResponse } from '@/domain/plan/types'
import type { PhotoRecord } from '@/services/device/photoTypes'
import { eatenWithoutClassPhoto, missingPhotosOf, uploadCandidatesOf } from './photoSync'

const box = (containerId: number, status: SnapshotContainer['status'], challengePhotoId: number | null): SnapshotContainer => ({
  containerId,
  mealDayOrder: 1,
  status,
  checkedDate: status === 'EATEN' ? '2027-02-01' : null,
  challengePhotoId,
  menu: null,
})

function today(containers: SnapshotContainer[], linked = true): TodayResponse {
  return {
    status: 'IN_PROGRESS',
    planId: 7,
    returnContainers: [],
    appNotices: [],
    challengeId: linked ? 31 : null,
    challengePhotoRequired: linked,
    progress: { madeCount: 4, eatenCount: 2, remainingCount: 2 },
    plan: { planId: 7, status: 'IN_PROGRESS', mealDates: ['2027-02-01'], myMenus: [], containers },
  } as unknown as TodayResponse
}

const rec = (sub: string, containerId: number, planId = 7): PhotoRecord => ({
  key: `${sub}:${planId}:${containerId}`,
  sub,
  planId,
  containerId,
  blob: new Blob(['x']),
  width: 1,
  height: 1,
  savedAt: '2027-02-01T00:00:00Z',
})

describe('H-1 연결된 판의 반 사진 없는 먹음 통', () => {
  const t = today([box(1, 'EATEN', null), box(2, 'EATEN', 90), box(3, 'UNDECIDED', null), box(4, 'EATEN', null)])

  it('연결된 판에서 먹음이고 반 사진이 null인 통만 고름', () => {
    expect(eatenWithoutClassPhoto(t).map((c) => c.containerId)).toEqual([1, 4])
  })

  it('연결되지 않은 판은 아무것도 고르지 않음', () => {
    expect(eatenWithoutClassPhoto(today([box(1, 'EATEN', null)], false))).toEqual([])
  })

  it('반 사진 번호 값이 없으면(옛 서버) 건드리지 않음', () => {
    const old = box(1, 'EATEN', null) as Partial<SnapshotContainer>
    delete old.challengePhotoId
    expect(eatenWithoutClassPhoto(today([old as SnapshotContainer]))).toEqual([])
  })

  it('이 기기에 사진이 있는 통만 자동 올리기 후보 (내 사진만)', () => {
    const records = [rec('me', 1), rec('other', 4), rec('me', 2), rec('me', 3)]
    expect(uploadCandidatesOf(t, records, 'me').map((c) => c.containerId)).toEqual([1])
  })

  it('다른 판 번호의 사진은 후보가 아님', () => {
    expect(uploadCandidatesOf(t, [rec('me', 1, 99)], 'me')).toEqual([])
  })

  it('기기에도 사진이 없는 통만 "반에 사진 올리기" 대상', () => {
    expect(missingPhotosOf(t, [rec('me', 1)], 'me').map((c) => c.containerId)).toEqual([4])
    // 다른 회원의 사진은 내 사진으로 치지 않음
    expect(missingPhotosOf(t, [rec('other', 1)], 'me').map((c) => c.containerId)).toEqual([1, 4])
    expect(missingPhotosOf(t, [], null)).toEqual([])
  })

  it('서버가 자동 올리기를 거절한 통은 기기 사진이 있어도 단추 대상에 들어감', () => {
    expect(missingPhotosOf(t, [rec('me', 1), rec('me', 4)], 'me', new Set([4])).map((c) => c.containerId)).toEqual([4])
  })
})
