/**
 * 로그인 상태 (메모리)
 * - AUTH_MODE=dev: `Bearer dev-{DEV_USER_SUB}` (D-01, 진입점 흉내·Prism 모두 이 머리글로 통과)
 * - AUTH_MODE=cognito: 로그인 부품(oidc-client-ts 가정, D-31)이 setAccessTokenProvider로 토큰 주는 함수를 넣음
 * - 접근 토큰은 메모리에만 둠. 갱신 토큰 IndexedDB 보관은 로그인 구현(B4) 몫 (HL 6.6)
 */
import { getAuthMode, requireConfig } from '@/config/runtime'

export type AccessTokenProvider = () => Promise<string | null> | string | null

let accessTokenProvider: AccessTokenProvider | null = null
let sessionSubProvider: (() => string | null) | null = null

/** cognito 모드에서 로그인 부품이 부름. null을 넣으면 로그아웃 */
export function setAccessTokenProvider(provider: AccessTokenProvider | null): void {
  accessTokenProvider = provider
}

/** dev 로그인 토큰: `dev-{sub}` */
export function devAccessToken(): string | null {
  const sub = requireConfig('DEV_USER_SUB').trim()
  return sub === '' ? null : `dev-${sub}`
}

/** 지금 쓸 Authorization 머리글 값. 로그인 전이면 null */
export async function getAuthorizationHeader(): Promise<string | null> {
  const token = getAuthMode() === 'dev' ? devAccessToken() : await (accessTokenProvider?.() ?? null)
  return token ? `Bearer ${token}` : null
}

/** cognito 모드에서 로그인 부품이 부름: 지금 로그인한 사용자 번호(ID 토큰 sub)를 주는 함수. null이면 로그아웃 */
export function setSessionSubProvider(provider: (() => string | null) | null): void {
  sessionSubProvider = provider
}

/**
 * 지금 로그인한 사용자 번호. 로그인 전이면 null
 * - 보낼 목록 한 건마다 만든 사람 sub를 붙이고, 지금 sub와 다르면 보내지 않음 (HL 6.6)
 * - dev: DEV_USER_SUB, cognito: 로그인 부품이 넣은 함수
 */
export function getSessionSub(): string | null {
  if (getAuthMode() === 'dev') {
    const sub = requireConfig('DEV_USER_SUB').trim()
    return sub === '' ? null : sub
  }
  return sessionSubProvider?.() ?? null
}
