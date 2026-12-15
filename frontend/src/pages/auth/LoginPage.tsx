/**
 * 24 로그인 (UFR-PREP-025, dev-plan 15-4)
 * - 아이디 + 비밀번호 → A02. 성공하면 지난 기록이 있으면 10 오늘, 새 계정이면 02 먹을 날 고르기
 * - 아이디가 없거나 비밀번호가 틀리면 같은 문구 (어느 쪽인지 알리지 않음, 서버 문구 그대로)
 * - 여러 번 틀려 잠기면(429 LOGIN_LOCKED) 몇 분 뒤 다시 하라고 알림
 * - 로그인이 풀렸는데 못 보낸 체크가 남아 있으면 위쪽 한 줄 (같은 계정으로 들어오면 이어서 보냄)
 * - 이메일을 받지 않아 비밀번호 찾기는 없음
 */
import { useId, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { BottomCta } from '@/components/common/BottomCta'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { lockedText, validateLogin } from '@/domain/auth/validation'
import { useAuthActions } from '@/hooks/useAuthActions'
import { accountKindOf, useLoginState, usePendingOutboxCount } from '@/hooks/usePlanCreation'
import { PATHS } from '@/router/screens'
import { ApiError, CLIENT_ERROR_MESSAGES } from '@/services/api/errors'
import { prepService } from '@/services/api/prepService'
import { Scene } from '@/components/common/Scene'
import './auth.css'

export default function LoginPage() {
  const navigate = useNavigate()
  const { announce } = useFeedback()
  const { loggedIn } = useLoginState()
  const { login } = useAuthActions()
  const pending = usePendingOutboxCount(!loggedIn)
  const ids = { loginId: useId(), password: useId() }
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ loginId?: string; password?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (loggedIn && !busy) return <Navigate to={PATHS.today} replace />

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const found = validateLogin(loginId, password)
    setErrors(found)
    setFormError(null)
    if (found.loginId || found.password) {
      announce(found.loginId ?? found.password ?? '')
      window.setTimeout(() => document.getElementById(found.loginId ? ids.loginId : ids.password)?.focus(), 0)
      return
    }
    setBusy(true)
    login(loginId, password)
      .then(async () => {
        // 지난 기록이 없는 새 계정이면 02부터. 그 밖 오류(끊김 등)는 10이 알아서 안내
        let kind: 'new' | 'member' = 'member'
        try {
          kind = accountKindOf(await prepService.getToday(), null)
        } catch (error) {
          kind = accountKindOf(null, error)
        }
        navigate(kind === 'new' ? PATHS.planDays : PATHS.today, { replace: true, state: { navDir: 'fade' } })
      })
      .catch((error: unknown) => {
        setBusy(false)
        const err = error instanceof ApiError ? error : null
        if (err?.code === 'LOGIN_LOCKED') setFormError(lockedText(err.message, err.context?.retryAfterSeconds))
        else setFormError(err && err.status !== 0 ? err.message : CLIENT_ERROR_MESSAGES.NETWORK_ERROR)
      })
  }

  return (
    <>
      <AppHeader title="로그인" back="history" historyFallback={PATHS.start} />
      <main id="main" className="page stack-xxl" aria-busy={busy || undefined}>
        {(pending.data ?? 0) > 0 && (
          <p className="card-info t-body2 pending-note">
            <Icon name="cloud" size={20} />
            <span>로그인하면 보내지 못한 체크 {pending.data}개를 이어서 보내요</span>
          </p>
        )}
        <Scene name="login" />
        <form id="login-form" className="auth-form stack-l" onSubmit={onSubmit} noValidate>
          <div>
            <label className="field-label" htmlFor={ids.loginId}>
              아이디
            </label>
            <div className={`field${errors.loginId ? ' is-error' : ''}`}>
              <input
                id={ids.loginId}
                name="loginId"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={20}
                value={loginId}
                aria-invalid={errors.loginId ? true : undefined}
                aria-describedby={errors.loginId ? `${ids.loginId}-err` : undefined}
                onChange={(e) => setLoginId(e.target.value)}
              />
            </div>
            <p className="error-text" id={`${ids.loginId}-err`} role="alert">
              {errors.loginId && (
                <>
                  <Icon name="alert" />
                  <span>{errors.loginId}</span>
                </>
              )}
            </p>
          </div>
          <div>
            <label className="field-label" htmlFor={ids.password}>
              비밀번호
            </label>
            <div className={`field${errors.password ? ' is-error' : ''}`}>
              <input
                id={ids.password}
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={64}
                value={password}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? `${ids.password}-err` : undefined}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <p className="error-text" id={`${ids.password}-err`} role="alert">
              {errors.password && (
                <>
                  <Icon name="alert" />
                  <span>{errors.password}</span>
                </>
              )}
            </p>
          </div>
          <p className="t-body2 t-sub">이메일을 받지 않아서 비밀번호를 찾을 수는 없어요.</p>
        </form>
      </main>
      <BottomCta spaced>
        <p className="error-text" role="alert">
          {formError && (
            <>
              <Icon name="alert" />
              <span>{formError}</span>
            </>
          )}
        </p>
        <button type="submit" form="login-form" className={`btn btn-primary${busy ? ' is-busy' : ''}`} aria-disabled={busy || undefined}>
          로그인
        </button>
        <Link className="btn btn-text" to={PATHS.signup} state={{ navDir: 'forward' }}>
          아직 회원이 아니에요 · 회원가입
        </Link>
      </BottomCta>
    </>
  )
}
