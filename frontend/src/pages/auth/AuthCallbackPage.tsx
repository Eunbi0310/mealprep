/**
 * 로그인 돌아오는 곳 /auth/callback (cognito 모드, OAUTH_REDIRECT_URI)
 * - 인가 코드를 토큰으로 바꾼 뒤 로그인 전에 남긴 일을 이어 감
 *   - 판 시작(03 → 04): 03으로 돌아가 판 시작을 이어서 (동의 값과 함께)
 *   - 다시 로그인(01 → 04): 10 오늘 (지난 기록 없는 새 계정이면 02)
 * - 실패 · 취소: 03이면 04 창 위쪽 "로그인이 되지 않았어요. 고른 내용은 그대로 있어요. 다시 눌러 주세요", 01이면 01로
 */
import { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { useAccountKind } from '@/hooks/usePlanCreation'
import type { PlanCountResumeState } from '@/pages/planNew/PlanCountPage'
import { PATHS } from '@/router/screens'
import { completeLoginCallback, takeLoginIntent, type LoginIntent } from '@/services/auth/login'

/** 한 번만 바꿈 (StrictMode 두 번 실행 · 다시 그리기에도 인가 코드는 한 번만 씀) */
let callbackOnce: Promise<{ ok: boolean; intent: LoginIntent | null }> | null = null

function runCallback() {
  callbackOnce ??= completeLoginCallback().then((ok) => ({ ok, intent: takeLoginIntent() }))
  return callbackOnce
}

export default function AuthCallbackPage() {
  const navigate = useNavigate()
  const accountKind = useAccountKind()

  useEffect(() => {
    let cancelled = false
    void runCallback().then(async ({ ok, intent }) => {
      if (cancelled) return
      if (intent?.kind === 'startPlan') {
        const state: PlanCountResumeState = ok
          ? { resume: 'startPlan', over14Confirmed: intent.over14Confirmed }
          : { loginFailed: true }
        navigate(PATHS.planCount, { replace: true, state })
        return
      }
      if (!ok) {
        navigate(PATHS.start, { replace: true })
        return
      }
      const kind = await accountKind()
      if (!cancelled) navigate(kind === 'new' ? PATHS.planDays : PATHS.today, { replace: true })
    })
    return () => {
      cancelled = true
    }
  }, [navigate, accountKind])

  return (
    <main id="main" className="page" aria-busy="true">
      <p className="t-body1 t-sub">로그인을 확인하고 있어요</p>
    </main>
  )
}
