/**
 * 가입·로그인·체험판·로그아웃 동작 (01 · 23 · 24 · 21)
 * - 성공하면 토큰 세션을 바꾸고, 판 짜기 쪽 조회를 새로 받게 함
 * - 체험판에서 다른 계정으로 로그인하면(H-5) 체험판 조회 값도 모두 비움
 * - 로그아웃은 조회 캐시를 모두 비움 (다른 계정으로 들어와도 앞 사람 값이 보이지 않게)
 * - 체험판 → 회원(P28): 같은 sub라 토큰은 그대로 두고 계정 정보만 바꿈. 같은 입력으로 다시 누르면 같은 멱등 키
 */
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef } from 'react'
import { getRuntimeConfig } from '@/config/runtime'
import { track } from '@/services/analytics/track'
import { authService, type SignupRequest } from '@/services/api/authService'
import { prepService } from '@/services/api/prepService'
import { hasSession, setSessionFromResponse, updateSessionAccount } from '@/services/auth/tokenSession'
import { signOut } from '@/services/auth/login'
import { newIdempotencyKey } from '@/services/outbox/outboxStore'
import { invalidatePlanState } from './planStateSync'

export type SignupFields = Omit<SignupRequest, 'privacyPolicyVersion'>

function policyVersion(): string {
  return getRuntimeConfig().PRIVACY_POLICY_VERSION ?? ''
}

export function useAuthActions() {
  const queryClient = useQueryClient()
  const convertAttempt = useRef<{ sig: string; key: string } | null>(null)

  /** A01 회원가입 → 바로 로그인 */
  const signup = useCallback(
    async (fields: SignupFields) => {
      const res = await authService.signup({ ...fields, nickname: fields.nickname.trim(), privacyPolicyVersion: policyVersion() })
      setSessionFromResponse(res)
      track({ name: 'sign_up', params: { method: 'member' } })
      invalidatePlanState(queryClient)
      return res.account
    },
    [queryClient],
  )

  /** A02 로그인 */
  const login = useCallback(
    async (loginId: string, password: string) => {
      const res = await authService.login({ loginId: loginId.trim(), password })
      if (hasSession()) queryClient.clear()
      setSessionFromResponse(res)
      track({ name: 'login', params: { method: 'login_id' } })
      invalidatePlanState(queryClient)
      return res.account
    },
    [queryClient],
  )

  /** A07 맞는지만 확인 (체험판은 그대로). 틀리면 A02와 같은 오류를 던짐 */
  const checkLogin = useCallback((loginId: string, password: string) => authService.checkLogin({ loginId: loginId.trim(), password }), [])

  /** A03 체험판으로 진행 */
  const startTrial = useCallback(async () => {
    const res = await authService.startTrial(policyVersion())
    setSessionFromResponse(res)
    track({ name: 'trial_start', params: {} })
    invalidatePlanState(queryClient)
    return res.account
  }, [queryClient])

  /** P28 체험판 → 회원 (기록 그대로 이어 감) */
  const convertTrial = useCallback(
    async (fields: SignupFields) => {
      const body = { ...fields, nickname: fields.nickname.trim(), privacyPolicyVersion: policyVersion() }
      const sig = JSON.stringify(body)
      if (!convertAttempt.current || convertAttempt.current.sig !== sig) {
        convertAttempt.current = { sig, key: newIdempotencyKey() }
      }
      const res = await prepService.convertTrialToMember(body, convertAttempt.current.key)
      convertAttempt.current = null
      updateSessionAccount({ accountType: res.accountType, loginId: res.loginId, nickname: res.nickname })
      track({ name: 'sign_up', params: { method: 'trial_convert' } })
      void queryClient.invalidateQueries({ queryKey: ['account'] })
      return res
    },
    [queryClient],
  )

  /** A05 로그아웃. 서버가 못 받으면 던짐 */
  const logout = useCallback(async () => {
    await signOut()
    track({ name: 'logout', params: {} })
    queryClient.clear()
  }, [queryClient])

  return { signup, login, checkLogin, startTrial, convertTrial, logout }
}
