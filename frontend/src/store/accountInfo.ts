/**
 * 가입한 계정 (21 내 정보 위쪽 줄, UFR-PREP-025 · ADR-023 · 결정 D-24)
 * - AUTH_MODE=dev: 런타임 설정 DEV_LOGIN_PROVIDER (kakao · google)
 * - AUTH_MODE=cognito: ID 토큰 `identities` 클레임의 providerName을 Cognito 외부 로그인 이름
 *   (COGNITO_IDP_KAKAO · COGNITO_IDP_GOOGLE)과 맞춰 봄. 로그인 부품이 setIdTokenClaimsProvider로 클레임 주는 함수를 넣음
 */
import { getAuthMode, getRuntimeConfig, type LoginProvider } from '@/config/runtime'
import { isPerDeviceSub } from './devSub'

export type IdTokenClaims = Record<string, unknown>

let claimsProvider: (() => IdTokenClaims | null) | null = null

/** cognito 모드에서 로그인 부품이 부름 (null이면 로그아웃) */
export function setIdTokenClaimsProvider(provider: (() => IdTokenClaims | null) | null): void {
  claimsProvider = provider
}

export const LOGIN_PROVIDER_LABEL: Record<LoginProvider, string> = {
  kakao: '카카오',
  google: '구글',
}

function asProvider(value: string | undefined): LoginProvider | null {
  const v = value?.trim().toLowerCase()
  return v === 'kakao' || v === 'google' ? v : null
}

/** ID 토큰 클레임에서 가입한 곳 찾기. 이름이 설정 값과 맞지 않으면 null */
export function providerFromClaims(
  claims: IdTokenClaims | null,
  idpNames: { kakao?: string; google?: string },
): LoginProvider | null {
  const identities = claims?.identities
  if (!Array.isArray(identities)) return null
  for (const identity of identities) {
    const name = typeof identity === 'object' && identity !== null ? (identity as { providerName?: unknown }).providerName : null
    if (typeof name !== 'string') continue
    if (idpNames.kakao && name === idpNames.kakao) return 'kakao'
    if (idpNames.google && name === idpNames.google) return 'google'
  }
  return null
}

/** 지금 로그인한 계정이 어디로 가입했는지. 모르면 null */
/** 체험 계정(기기별 번호)으로 가입했는지 (21 "이 기기 체험 계정") */
export function isTrialAccount(): boolean {
  return getAuthMode() === 'dev' && isPerDeviceSub()
}

export function getLoginProvider(): LoginProvider | null {
  const config = getRuntimeConfig()
  if (getAuthMode() === 'dev') return asProvider(config.DEV_LOGIN_PROVIDER)
  return providerFromClaims(claimsProvider?.() ?? null, {
    kakao: config.COGNITO_IDP_KAKAO,
    google: config.COGNITO_IDP_GOOGLE,
  })
}
