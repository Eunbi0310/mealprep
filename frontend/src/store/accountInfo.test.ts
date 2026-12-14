import { afterEach, describe, expect, it } from 'vitest'
import { getLoginProvider, providerFromClaims, setIdTokenClaimsProvider } from './accountInfo'

const names = { kakao: 'Kakao', google: 'Google' }

afterEach(() => {
  setIdTokenClaimsProvider(null)
  delete window.__runtime_config__
})

describe('21 가입한 곳 (D-24)', () => {
  it('ID 토큰 identities의 providerName으로 카카오 · 구글을 찾음', () => {
    expect(providerFromClaims({ identities: [{ providerName: 'Kakao' }] }, names)).toBe('kakao')
    expect(providerFromClaims({ identities: [{ providerName: 'Google' }] }, names)).toBe('google')
  })
  it('설정과 맞지 않거나 identities가 없으면 모름', () => {
    expect(providerFromClaims({ identities: [{ providerName: 'Facebook' }] }, names)).toBeNull()
    expect(providerFromClaims({}, names)).toBeNull()
    expect(providerFromClaims(null, names)).toBeNull()
  })
  it('로컬(dev)은 DEV_LOGIN_PROVIDER', () => {
    window.__runtime_config__ = { PREP_HOST: 'x', RECIPE_HOST: 'y', AUTH_MODE: 'dev', DEV_LOGIN_PROVIDER: 'google' }
    expect(getLoginProvider()).toBe('google')
  })
  it('cognito는 들여온 클레임 공급자에서 읽음', () => {
    window.__runtime_config__ = { PREP_HOST: 'x', RECIPE_HOST: 'y', AUTH_MODE: 'cognito', COGNITO_IDP_KAKAO: 'Kakao', COGNITO_IDP_GOOGLE: 'Google' }
    setIdTokenClaimsProvider(() => ({ identities: [{ providerName: 'Kakao' }] }))
    expect(getLoginProvider()).toBe('kakao')
  })
})
