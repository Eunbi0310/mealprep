/**
 * 따라하기 안내 상태 보관 (G-6): 끝낸 단계를 이 기기(localStorage)에 기억
 * - 저장소를 못 쓰는 기기(사생활 보호 모드 등)는 이번 접속 동안만 기억 (안내가 한 번 더 뜰 수는 있어도 막히지 않음)
 */
import { GUIDE_STORAGE_KEY } from '@/config/guide'
import { EMPTY_GUIDE_STATE, parseGuideState, type GuideState } from '@/domain/guide/guide'

let cache: GuideState | null = null
const listeners = new Set<() => void>()

function read(): GuideState {
  try {
    return parseGuideState(window.localStorage.getItem(GUIDE_STORAGE_KEY))
  } catch {
    return EMPTY_GUIDE_STATE
  }
}

/** useSyncExternalStore용: 같은 값이면 같은 객체를 돌려줌 */
export function getGuideState(): GuideState {
  cache ??= read()
  return cache
}

export function saveGuideState(next: GuideState): void {
  cache = next
  try {
    window.localStorage.setItem(GUIDE_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 못 적어도 이번 접속 동안은 cache가 기억함
  }
  listeners.forEach((l) => l())
}

export function subscribeGuideState(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key !== GUIDE_STORAGE_KEY) return
    cache = read()
    listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** 시험용: 기억을 비우고 다시 읽게 함 */
export function resetGuideStateCache(): void {
  cache = null
}
