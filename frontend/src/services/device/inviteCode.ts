/**
 * 초대 번호 넘겨주기 (26, sessionStorage)
 * - 초대 링크 `/challenge/join?code=…`의 번호를 주소에서 지우고 이 탭에만 둠. GTM이 주소를 읽으므로 그보다 먼저 지워야 함
 *   (main.tsx가 맨 먼저 부르는 hideInviteCode.ts)
 * - 새로고침하거나 가입 · 로그인하고 돌아와도 번호가 남음. 참여에 성공하면 지움
 * - 저장소를 못 쓰는 기기: 주소를 그대로 두고 그 방문에서는 GTM을 불러오지 않음 (isInviteCodeExposed)
 */
import { CHALLENGE_JOIN_PATH } from '@/config/challenge'

const KEY = 'mealprep.inviteCode'
const CODE_PARAM = 'code'

/** 저장소에 못 넣은 번호 (앱 안에서 화면을 옮길 때만 씀) */
let memory: string | null = null
let exposed = false

/** 번호를 둠. 저장소에 실제로 남았으면 true */
export function saveInviteCode(code: string): boolean {
  try {
    window.sessionStorage.setItem(KEY, code)
    memory = null
    return window.sessionStorage.getItem(KEY) === code
  } catch {
    memory = code
    return false
  }
}

export function loadInviteCode(): string {
  if (memory !== null) return memory
  try {
    return window.sessionStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

export function clearInviteCode(): void {
  memory = null
  try {
    window.sessionStorage.removeItem(KEY)
  } catch {
    // 저장소를 못 쓰는 기기
  }
}

/** 초대 번호를 주소에서 지우지 못했는지 (이 방문 내내 유지) */
export function isInviteCodeExposed(): boolean {
  return exposed
}

/** 초대 링크로 열었으면 번호를 저장소로 옮기고 주소에서 번호만 지움 (다른 값은 그대로) */
export function hideInviteCodeFromUrl(): void {
  const { pathname, search, hash } = window.location
  // 라우터처럼 대소문자와 끝 / 를 가리지 않음
  if (pathname.toLowerCase().replace(/\/+$/, '') !== CHALLENGE_JOIN_PATH) return
  const params = new URLSearchParams(search)
  if (!params.has(CODE_PARAM)) return
  const code = params.get(CODE_PARAM) ?? ''
  if (code && !saveInviteCode(code)) {
    exposed = true
    return
  }
  params.delete(CODE_PARAM)
  const rest = params.toString()
  try {
    window.history.replaceState(window.history.state, '', `${pathname}${rest ? `?${rest}` : ''}${hash}`)
  } catch {
    exposed = true
  }
}
