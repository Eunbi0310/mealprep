/**
 * dev 모드 사용자 번호 (DEV_USER_SUB)
 * - 보통(local-tester-01 등): 설정 값 그대로
 * - "per-device" (배포 체험): 브라우저마다 `trial-{UUID}` 번호를 만들어 localStorage `mealprep.deviceSub`에 둠
 *   처음 필요할 때 만들고 이후 재사용. 탈퇴 때 기기 저장소 비우기(열쇠 앞 'mealprep.')가 지워 다음 방문은 새 번호
 * - 번호 모양은 게이트웨이 규칙 ^Bearer dev-([A-Za-z0-9._@:-]{1,128})$ 안 (영문·숫자·하이픈)
 */
import { getRuntimeConfig, requireConfig } from '@/config/runtime'

export const PER_DEVICE = 'per-device'
export const DEVICE_SUB_KEY = 'mealprep.deviceSub'

let memorySub: string | null = null // 저장소를 못 쓰는 기기에서만 씀

function randomUuid(): string {
  const c = globalThis.crypto
  if (typeof c?.randomUUID === 'function') return c.randomUUID()
  const b = c.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** 체험 계정(기기별 번호) 모드인지 */
export function isPerDeviceSub(): boolean {
  return (getRuntimeConfig().DEV_USER_SUB ?? '').trim() === PER_DEVICE
}

/** 이 기기에 이미 있는 번호 (만들지 않음). 없으면 null */
export function peekDeviceSub(): string | null {
  try {
    return window.localStorage.getItem(DEVICE_SUB_KEY) ?? memorySub
  } catch {
    return memorySub
  }
}

/** 이 기기 번호. 없으면 만들어 둠 */
function deviceSub(): string {
  const have = peekDeviceSub()
  if (have) return have
  const sub = `trial-${randomUuid()}`
  try {
    window.localStorage.setItem(DEVICE_SUB_KEY, sub)
  } catch {
    memorySub = sub
  }
  return sub
}

/** 이 기기 번호 지움 (탈퇴 뒤 새 번호로 시작) */
export function clearDeviceSub(): void {
  memorySub = null
  try {
    window.localStorage.removeItem(DEVICE_SUB_KEY)
  } catch {
    // 저장소를 못 쓰는 기기
  }
}

/** dev 모드 사용자 번호. 빈 값이면 '' */
export function resolveDevSub(): string {
  const configured = requireConfig('DEV_USER_SUB').trim()
  return configured === PER_DEVICE ? deviceSub() : configured
}

/** 로그인 표시 비교용: 만들지 않고 현재 번호만 봄 (per-device인데 아직 없으면 null) */
export function peekDevSub(): string | null {
  const configured = requireConfig('DEV_USER_SUB').trim()
  return configured === PER_DEVICE ? peekDeviceSub() : configured
}
