/**
 * 기기 저장소 (IndexedDB, idb 얇은 감싸기, HL 6.1.2)
 * - planCopy: 사용자별 마지막 오늘 화면 값(P01 응답 = 판 사본 포함). 인터넷이 끊겨도 이 값으로 그림
 * - outbox: 보낼 목록 (기기에 먼저 남긴 체크·통 수 고치기, HL 6.6)
 * - photos: 먹음 사진 (UFR-PREP-185, D-26). 크기 줄인 Blob, 서버로 보내지 않음 (판 2에서 더함)
 * - IndexedDB를 못 쓰는 기기(사생활 보호 창 등)는 null → 부르는 쪽이 메모리로만 씀
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { TodayResponse } from '@/domain/plan/types'
import type { OutboxItem } from '@/services/outbox/types'
import type { PhotoRecord } from './photoTypes'

export const DEVICE_DB_NAME = 'mealprep-device'
export const DEVICE_DB_VERSION = 2

export interface PlanCopyRecord {
  sub: string
  /** 서버에서 받은 시각 (ISO) */
  savedAt: string
  today: TodayResponse
}

export interface DeviceDbSchema extends DBSchema {
  planCopy: { key: string; value: PlanCopyRecord }
  outbox: { key: string; value: OutboxItem; indexes: { bySub: string } }
  photos: { key: string; value: PhotoRecord; indexes: { bySub: string } }
}

let dbPromise: Promise<IDBPDatabase<DeviceDbSchema> | null> | null = null

export function deviceDb(): Promise<IDBPDatabase<DeviceDbSchema> | null> {
  if (!dbPromise) {
    dbPromise =
      typeof indexedDB === 'undefined'
        ? Promise.resolve(null)
        : openDB<DeviceDbSchema>(DEVICE_DB_NAME, DEVICE_DB_VERSION, {
            upgrade(db, oldVersion) {
              if (oldVersion < 1) {
                db.createObjectStore('planCopy', { keyPath: 'sub' })
                const outbox = db.createObjectStore('outbox', { keyPath: 'key' })
                outbox.createIndex('bySub', 'sub')
              }
              if (oldVersion < 2) {
                const photos = db.createObjectStore('photos', { keyPath: 'key' })
                photos.createIndex('bySub', 'sub')
              }
            },
          }).catch(() => null)
  }
  return dbPromise
}

/** 연결을 닫고 다음 부름 때 다시 엶 (시험·탈퇴 뒤) */
export async function closeDeviceDb(): Promise<void> {
  const db = await dbPromise
  db?.close()
  dbPromise = null
}

/** 기기 저장소 모두 비움 (22 탈퇴 확인 뒤, 로그아웃 확인 뒤) */
export async function clearDeviceData(): Promise<void> {
  const db = await deviceDb()
  if (!db) return
  const tx = db.transaction(['planCopy', 'outbox', 'photos'], 'readwrite')
  await Promise.all([tx.objectStore('planCopy').clear(), tx.objectStore('outbox').clear(), tx.objectStore('photos').clear(), tx.done])
}
