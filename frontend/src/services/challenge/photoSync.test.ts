import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SnapshotContainer, TodayResponse } from '@/domain/plan/types'
import { challengeService } from '@/services/api/challengeService'
import { photoKey, savePhoto } from '@/services/device/photoStore'
import { ApiError } from '@/services/api/errors'
import { isAutoRejected, markUploaded, resetPhotoSync, syncChallengePhotos } from './photoSync'

const box = (containerId: number, status: SnapshotContainer['status'] = 'EATEN'): SnapshotContainer => ({
  containerId,
  mealDayOrder: 1,
  status,
  checkedDate: null,
  challengePhotoId: null,
  menu: null,
})

const today = {
  status: 'IN_PROGRESS',
  planId: 7,
  returnContainers: [],
  appNotices: [],
  challengeId: 31,
  challengePhotoRequired: true,
  progress: { madeCount: 3, eatenCount: 3, remainingCount: 0 },
  plan: { planId: 7, status: 'IN_PROGRESS', mealDates: ['2027-02-01'], myMenus: [], containers: [box(1), box(2), box(3)] },
} as unknown as TodayResponse

async function putPhoto(sub: string, containerId: number) {
  await savePhoto({ key: photoKey(sub, 7, containerId), sub, planId: 7, containerId, blob: new Blob([`p${containerId}`]), width: 1, height: 1, savedAt: '2027-02-01T00:00:00Z' })
}

let upload: ReturnType<typeof vi.spyOn>

beforeEach(async () => {
  resetPhotoSync()
  upload = vi.spyOn(challengeService, 'checkEatenWithPhoto').mockResolvedValue({} as never)
  await putPhoto('me', 1)
  await putPhoto('me', 2)
  await putPhoto('other', 3)
})
afterEach(() => vi.restoreAllMocks())

const opts = (extra = {}) => ({ sub: 'me', getToday: () => today, ...extra })

describe('H-1 기기 사진 자동 올리기', () => {
  it('내 기기 사진이 있는 통만 한 통씩 차례로 올림 (다른 회원 사진은 올리지 않음)', async () => {
    const order: number[] = []
    upload.mockImplementation(async (_plan: number, containerId: number) => {
      order.push(containerId)
      return {} as never
    })
    expect(await syncChallengePhotos(opts())).toBe(2)
    expect(order).toEqual([1, 2])
    expect(upload).toHaveBeenCalledWith(7, 1, expect.objectContaining({ method: 'CORRECTION' }))
  })

  it('같은 통을 두 번 올리지 않음 (동시에 두 번 불러도)', async () => {
    const [a, b] = await Promise.all([syncChallengePhotos(opts()), syncChallengePhotos(opts())])
    expect(a + b).toBe(2)
    expect(upload).toHaveBeenCalledTimes(2)
    expect(await syncChallengePhotos(opts())).toBe(0)
  })

  it('먹음+사진 창이 이미 올린 통(markUploaded)은 건너뜀', async () => {
    markUploaded('me', 7, 1)
    expect(await syncChallengePhotos(opts())).toBe(1)
    expect(upload).toHaveBeenCalledTimes(1)
    expect(upload).toHaveBeenCalledWith(7, 2, expect.anything())
  })

  it('실패하면 던지지 않고 다음 기회(30초 뒤나 force)에 다시 함', async () => {
    upload.mockRejectedValueOnce(new Error('끊김')).mockRejectedValueOnce(new Error('끊김'))
    let now = 1_000
    const o = () => opts({ now: () => now })
    expect(await syncChallengePhotos(o())).toBe(0)
    expect(upload).toHaveBeenCalledTimes(2)
    now += 5_000
    expect(await syncChallengePhotos(o())).toBe(0)
    expect(upload).toHaveBeenCalledTimes(2)
    expect(await syncChallengePhotos(opts({ force: true, now: () => now }))).toBe(2)
    expect(upload).toHaveBeenCalledTimes(4)
  })

  it('인터넷이 끊겨 있으면 시도하지 않음', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(await syncChallengePhotos(opts())).toBe(0)
    expect(upload).not.toHaveBeenCalled()
  })

  it('먹음이 아니거나 반 사진이 이미 있는 통은 올리지 않음', async () => {
    const t = {
      ...today,
      plan: { ...today.plan, containers: [{ ...box(1), challengePhotoId: 55 }, box(2, 'UNDECIDED')] },
    } as TodayResponse
    expect(await syncChallengePhotos({ sub: 'me', getToday: () => t })).toBe(0)
    expect(upload).not.toHaveBeenCalled()
  })

  const err = (status: number) => new ApiError({ status, code: 'UNKNOWN_ERROR' as never, message: 'x', details: [], context: null, retryAfterSeconds: null })

  it('서버가 4xx로 거절한 통은 이번 실행 동안 다시 시도하지 않고(force여도), 다른 통은 계속 올림', async () => {
    upload.mockImplementation(async (_plan: number, containerId: number) => {
      if (containerId === 1) throw err(422)
      return {} as never
    })
    expect(await syncChallengePhotos(opts())).toBe(1)
    expect(isAutoRejected('me', 7, 1)).toBe(true)
    expect(isAutoRejected('me', 7, 2)).toBe(false)
    upload.mockClear()
    expect(await syncChallengePhotos(opts({ force: true }))).toBe(0)
    expect(upload).not.toHaveBeenCalled()
  })

  it('사용자가 다른 사진으로 올려 성공하면(markUploaded) 거절 표시가 풀림', async () => {
    upload.mockRejectedValue(err(400))
    await syncChallengePhotos(opts())
    expect(isAutoRejected('me', 7, 1)).toBe(true)
    markUploaded('me', 7, 1)
    expect(isAutoRejected('me', 7, 1)).toBe(false)
  })

  it.each([0, 401, 429, 500, 503])('상태 %i는 거절로 치지 않고 다음 기회에 다시 함', async (status) => {
    upload.mockRejectedValue(err(status))
    await syncChallengePhotos(opts())
    expect(isAutoRejected('me', 7, 1)).toBe(false)
    upload.mockClear()
    upload.mockResolvedValue({} as never)
    expect(await syncChallengePhotos(opts({ force: true }))).toBe(2)
  })
})
