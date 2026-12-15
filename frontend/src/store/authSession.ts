/**
 * 로그인 상태 (메모리, v1.1)
 * - AUTH_MODE=token(기본): 서버가 준 접근 토큰 `Bearer {토큰}` (services/auth/tokenSession)
 * - AUTH_MODE=dev: Prism 목업 전용. `Bearer dev-{DEV_USER_SUB}` (로그인 여부와 상관없이 늘 붙임)
 */
import { getAuthMode } from '@/config/runtime'
import { getAccessToken, getSessionUserSub } from '@/services/auth/tokenSession'
import { resolveDevSub } from './devSub'

/** 지금 쓸 Authorization 머리글 값. 로그인 전이면 null */
export async function getAuthorizationHeader(): Promise<string | null> {
  if (getAuthMode() === 'dev') {
    const sub = resolveDevSub()
    return sub === '' ? null : `Bearer dev-${sub}`
  }
  const token = await getAccessToken()
  return token ? `Bearer ${token}` : null
}

/**
 * 지금 로그인한 사용자 번호. 로그인 전이면 null
 * - 보낼 목록 한 건마다 만든 사람 sub를 붙이고, 지금 sub와 다르면 보내지 않음 (HL 6.6)
 */
export function getSessionSub(): string | null {
  if (getAuthMode() === 'dev') {
    const sub = resolveDevSub()
    return sub === '' ? null : sub
  }
  return getSessionUserSub()
}
