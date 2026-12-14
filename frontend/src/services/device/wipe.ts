/**
 * 기기 저장소 모두 비우기 (22 탈퇴가 끝난 뒤, UFR-PREP-040 "이 휴대폰에 남은 기록 (통 사진 포함)")
 * - IndexedDB mealprep-device: 판 사본 · 보낼 목록 · 먹음 사진
 * - 보낼 목록 메모리 사본, 이 앱이 쓴 localStorage · sessionStorage 값 (열쇠 앞 'mealprep.')
 * - 로그인 저장소는 로그인 부품의 signOutOnDevice가 지움 (22가 함께 부름)
 */
import { resetOutboxMirror } from '@/services/outbox/outboxStore'
import { clearDeviceData } from './db'
import { notifyPhotosChanged } from './photoStore'

export const APP_STORAGE_PREFIX = 'mealprep.'

function clearPrefixed(storage: Storage): void {
  const keys: string[] = []
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i)
    if (k?.startsWith(APP_STORAGE_PREFIX)) keys.push(k)
  }
  for (const k of keys) storage.removeItem(k)
}

export async function wipeDeviceData(): Promise<void> {
  await clearDeviceData()
  resetOutboxMirror()
  for (const get of [() => window.localStorage, () => window.sessionStorage]) {
    try {
      clearPrefixed(get())
    } catch {
      // 저장소를 못 쓰는 기기
    }
  }
  notifyPhotosChanged()
}
