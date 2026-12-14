import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDeviceDb, deviceDb } from './db'
import { countPhotos, listPhotos, photoKey, removePhoto, savePhoto } from './photoStore'
import { wipeDeviceData } from './wipe'

const photo = (containerId: number, savedAt = '2026-12-12T08:00:00+09:00') => ({
  key: photoKey('tester-a', 7, containerId),
  sub: 'tester-a',
  planId: 7,
  containerId,
  blob: new Blob(['jpeg'], { type: 'image/jpeg' }),
  width: 720,
  height: 540,
  savedAt,
})

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  await closeDeviceDb()
})

afterEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
})

describe('먹음 사진 저장소 (기기 안에만)', () => {
  it('남기기 · 목록 · 빼기 (뺀 사진을 돌려줘 되돌리기 가능)', async () => {
    expect((await savePhoto(photo(3))).ok).toBe(true)
    expect((await listPhotos('tester-a', 7)).map((p) => p.containerId)).toEqual([3])
    expect(await listPhotos('tester-a', 8)).toEqual([])
    const removed = await removePhoto('tester-a', 7, 3)
    expect(removed?.containerId).toBe(3)
    expect(await countPhotos('tester-a')).toBe(0)
    await savePhoto(removed!)
    expect(await countPhotos('tester-a')).toBe(1)
  })
})

describe('탈퇴 뒤 기기 비우기 (22)', () => {
  it('판 사본 · 보낼 목록 · 사진 · 앱 값(mealprep.)을 지우고 다른 값은 그대로', async () => {
    await savePhoto(photo(1))
    const db = await deviceDb()
    await db!.put('planCopy', { sub: 'tester-a', today: {}, savedAt: 'x' } as never)
    window.localStorage.setItem('mealprep.photoNotice.tester-a', '1')
    window.localStorage.setItem('other.app', 'keep')
    window.sessionStorage.setItem('mealprep.review.7', '{}')

    await wipeDeviceData()

    expect(await countPhotos('tester-a')).toBe(0)
    expect(await (await deviceDb())!.count('planCopy')).toBe(0)
    expect(await (await deviceDb())!.count('outbox')).toBe(0)
    expect(window.localStorage.getItem('mealprep.photoNotice.tester-a')).toBeNull()
    expect(window.sessionStorage.getItem('mealprep.review.7')).toBeNull()
    expect(window.localStorage.getItem('other.app')).toBe('keep')
  })
})
