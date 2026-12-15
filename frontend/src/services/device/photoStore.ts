/**
 * 먹음 사진 저장소 (IndexedDB `photos`, 기기 안에만, 서버로 보내지 않음 · UFR-PREP-185 · HL 6.1.3 3번)
 * - 통 하나에 사진 1장. 열쇠 `${sub}:${planId}:${containerId}`
 * - 저장 공간이 모자라면 이 사용자의 가장 오래된 사진 1장을 지우고 한 번 더 해 봄 (부르는 쪽이 안내)
 * - 바뀌면 듣는 쪽(usePlanPhotos)에 알림
 */
import { deviceDb } from './db'
import type { PhotoRecord } from './photoTypes'

export function photoKey(sub: string, planId: number, containerId: number): string {
  return `${sub}:${planId}:${containerId}`
}

const listeners = new Set<() => void>()

export function subscribePhotos(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

function emit(): void {
  for (const fn of listeners) fn()
}

export async function listPhotos(sub: string, planId: number): Promise<PhotoRecord[]> {
  const db = await deviceDb()
  if (!db) return []
  try {
    const all = await db.getAllFromIndex('photos', 'bySub', sub)
    return all.filter((p) => p.planId === planId)
  } catch {
    return []
  }
}

/** 이 사용자의 사진 모두 (20 돌아보기 달력 · 지난 판 대표 사진) */
export async function listAllPhotos(sub: string): Promise<PhotoRecord[]> {
  const db = await deviceDb()
  if (!db) return []
  try {
    return await db.getAllFromIndex('photos', 'bySub', sub)
  } catch {
    return []
  }
}

function isQuotaError(e: unknown): boolean {
  return e instanceof DOMException && (e.name === 'QuotaExceededError' || e.code === 22)
}

export interface SavePhotoResult {
  ok: boolean
  /** 공간이 모자라 오래된 사진을 지웠으면 true */
  removedOldest: boolean
}

export async function savePhoto(record: PhotoRecord): Promise<SavePhotoResult> {
  const db = await deviceDb()
  if (!db) return { ok: false, removedOldest: false }
  try {
    await db.put('photos', record)
    emit()
    return { ok: true, removedOldest: false }
  } catch (e) {
    if (!isQuotaError(e)) return { ok: false, removedOldest: false }
  }
  // 공간 모자람: 가장 오래된 사진 1장을 지우고 한 번 더
  try {
    const mine = (await db.getAllFromIndex('photos', 'bySub', record.sub)).filter((p) => p.key !== record.key)
    const oldest = mine.sort((a, b) => a.savedAt.localeCompare(b.savedAt))[0]
    if (!oldest) return { ok: false, removedOldest: false }
    await db.delete('photos', oldest.key)
    await db.put('photos', record)
    emit()
    return { ok: true, removedOldest: true }
  } catch {
    emit()
    return { ok: false, removedOldest: false }
  }
}

/** 사진 빼기. 뺀 사진을 돌려줌 (되돌리기 5초용) */
export async function removePhoto(sub: string, planId: number, containerId: number): Promise<PhotoRecord | null> {
  const db = await deviceDb()
  if (!db) return null
  const key = photoKey(sub, planId, containerId)
  try {
    const old = (await db.get('photos', key)) ?? null
    if (old) {
      await db.delete('photos', key)
      emit()
    }
    return old
  } catch {
    return null
  }
}

/** 이 사용자의 사진 모두 빼기 (시험 · 탈퇴는 clearDeviceData가 통째로 비움) */
export async function countPhotos(sub: string): Promise<number> {
  const db = await deviceDb()
  if (!db) return 0
  try {
    return await db.countFromIndex('photos', 'bySub', sub)
  } catch {
    return 0
  }
}

/** 시험 · 탈퇴 뒤 듣는 쪽에 바뀜을 알림 */
export function notifyPhotosChanged(): void {
  emit()
}
