/**
 * 사용자 번호 보조 (v1.1)
 * - 옛 체험 번호: v1.0이 기기 localStorage `mealprep.deviceSub`에 둔 `trial-{UUID}`. 새 번호는 더 만들지 않음.
 *   앱을 열 때 A06으로 한 번만 새 토큰으로 옮기고 열쇠를 지움 (dev-plan 15-2)
 * - AUTH_MODE=dev(Prism 목업 전용)의 시험 사용자 번호: DEV_USER_SUB 값 그대로
 */
import { requireConfig } from '@/config/runtime'

export const DEVICE_SUB_KEY = 'mealprep.deviceSub'

/** 옛 체험 번호 읽기. 없으면 null */
export function peekLegacyDeviceSub(): string | null {
  try {
    const value = window.localStorage.getItem(DEVICE_SUB_KEY)
    return value && value.trim() !== '' ? value.trim() : null
  } catch {
    return null
  }
}

/** 옛 체험 번호 지우기 (옮김 성공·실패 모두, 탈퇴 때도) */
export function clearDeviceSub(): void {
  try {
    window.localStorage.removeItem(DEVICE_SUB_KEY)
  } catch {
    // 저장소를 못 쓰는 기기
  }
}

/** AUTH_MODE=dev 시험 사용자 번호. 빈 값이면 '' */
export function resolveDevSub(): string {
  return requireConfig('DEV_USER_SUB').trim()
}
