/**
 * 토큰 세션 (v1.1, dev-plan 15-2)
 * - 접근 토큰은 메모리에만 둠 (새로 고치면 사라짐). 갱신 토큰은 서버가 HttpOnly 쿠키로 둠 → 화면은 읽지 못함
 * - 앱을 열 때 A04 한 번: 성공이면 로그인 상태. 401이고 v1.0 옛 체험 번호가 있으면 A06 한 번 (성공·실패 모두 그 열쇠 지움)
 * - API가 401을 받으면 A04 한 번(여러 요청이 동시에 401이어도 하나만 부름) → 같은 요청을 다시. 또 401이면 로그인 풀림
 * - 사용자 번호(sub)는 접근 토큰 몸통에서 읽음 (서명 확인은 진입점 몫). 보낼 목록의 "만든 사람" 비교에 씀
 */
import { ApiError } from '@/services/api/errors'
import { authService, type AccountInfo, type AuthTokenResponse } from '@/services/api/authService'
import { clearDeviceSub, peekLegacyDeviceSub } from '@/store/devSub'

interface Session {
  accessToken: string
  sub: string | null
  /** 접근 토큰이 끝나는 때 (ms). 모르면 0 */
  expiresAtMs: number
  account: AccountInfo
}

/** 끝나기 이만큼 전부터는 미리 새로 받음 */
const EARLY_REFRESH_MS = 10_000

let session: Session | null = null
let inflight: Promise<boolean> | null = null
let version = 0
const listeners = new Set<() => void>()

function emit(): void {
  version += 1
  listeners.forEach((l) => l())
}

/** 접근 토큰(JWT) 몸통의 sub. 모양이 틀리면 null */
export function subFromAccessToken(token: string): string | null {
  const part = token.split('.')[1]
  if (!part) return null
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=')
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes))
    const sub = typeof payload === 'object' && payload !== null ? (payload as { sub?: unknown }).sub : null
    return typeof sub === 'string' && sub !== '' ? sub : null
  } catch {
    return null
  }
}

/** 로그인·가입·체험판·갱신 응답을 세션으로 */
export function setSessionFromResponse(res: AuthTokenResponse, now: number = Date.now()): void {
  session = {
    accessToken: res.accessToken,
    sub: subFromAccessToken(res.accessToken),
    expiresAtMs: res.expiresIn > 0 ? now + res.expiresIn * 1000 : 0,
    account: res.account,
  }
  emit()
}

/** 이 기기 세션만 지움 (서버 쪽 세션은 그대로) */
export function clearSession(): void {
  if (!session) return
  session = null
  emit()
}

/** 체험판 → 회원 전환(P28) 뒤 계정 정보만 바꿈. 같은 sub·토큰 */
export function updateSessionAccount(account: AccountInfo): void {
  if (!session) return
  session = { ...session, account }
  emit()
}

export function hasSession(): boolean {
  return session !== null
}

export function getSessionUserSub(): string | null {
  return session?.sub ?? null
}

export function getSessionAccount(): AccountInfo | null {
  return session?.account ?? null
}

/** useSyncExternalStore용 */
export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** useSyncExternalStore용: 세션이 바뀔 때마다 달라지는 값 */
export function getSessionVersion(): number {
  return version
}

function isExpiring(now: number): boolean {
  return !!session && session.expiresAtMs > 0 && now >= session.expiresAtMs - EARLY_REFRESH_MS
}

/** 지금 쓸 접근 토큰. 곧 끝나면 먼저 새로 받음. 로그인 전이면 null */
export async function getAccessToken(now: number = Date.now()): Promise<string | null> {
  if (!session) return null
  if (isExpiring(now)) await refreshSession()
  return session?.accessToken ?? null
}

/**
 * A04: 접근 토큰 다시 받기. 동시에 여러 번 불러도 요청은 하나
 * - 성공 true. 갱신 토큰이 안 맞으면(401) 세션을 지우고 false. 연결 문제면 세션을 그대로 두고 false
 */
export function refreshSession(): Promise<boolean> {
  inflight ??= authService
    .refreshToken()
    .then((res) => {
      setSessionFromResponse(res)
      return true
    })
    .catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401) clearSession()
      return false
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}

/** 앱을 열 때 한 번 (화면을 그리기 전). 실패해도 던지지 않음: 로그인 전이면 01이 보임 */
export async function restoreSession(): Promise<void> {
  try {
    const res = await authService.refreshToken()
    setSessionFromResponse(res)
    clearDeviceSub() // 이미 새 세션이 있으면 옛 번호는 쓸 일 없음
    return
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) return // 연결 문제: 옛 번호를 지우지 않음
  }
  const legacy = peekLegacyDeviceSub()
  if (!legacy) return
  try {
    setSessionFromResponse(await authService.claimLegacyTrial(legacy))
    clearDeviceSub()
  } catch (error) {
    // 옮길 수 없음(401·404 등)이면 열쇠를 지움. 연결 문제면 다음에 다시 시도
    if (error instanceof ApiError && error.status > 0) clearDeviceSub()
  }
}

/** A05 + 이 기기 세션 지움. 서버가 못 받았으면 던짐 (쿠키가 남은 채 화면만 나가지 않게) */
export async function logoutSession(): Promise<void> {
  await authService.logout()
  clearSession()
}

/** 시험용: 모듈 상태 비움 */
export function resetTokenSessionForTest(): void {
  session = null
  inflight = null
  version = 0
  listeners.clear()
}
