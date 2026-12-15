/**
 * 23 회원가입 (UFR-PREP-020, dev-plan 15-4)
 * - 아이디 · 비밀번호 · 비밀번호 다시 · 닉네임 · 처리방침 동의 (이메일 · 14세 확인란 없음, 결정 A-1 · K-1)
 * - 로그인 전: A01 → 바로 로그인 → 02 먹을 날 고르기
 * - 체험판 세션이면: P28 (같은 계정, 지금 기록이 그대로 이어짐) → 10 오늘 (토큰은 다시 받지 않음)
 * - 이미 계정이 있으면 24 로그인으로 (체험판에서도, H-5). 반 챌린지에서 왔으면 끝난 뒤 그 화면으로 되돌아감
 * - 이미 회원이면 10으로. 서버 오류는 알맞은 칸 밑에 쉬운 말로 (같은 아이디 · 입력 규칙 · 잠깐 뒤 다시)
 */
import { useId, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { BottomCta } from '@/components/common/BottomCta'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { nextPathOf } from '@/domain/auth/afterAuth'
import { checkLoginId, validateSignup, type SignupErrors, type SignupField } from '@/domain/auth/validation'
import { useAuthActions } from '@/hooks/useAuthActions'
import { useLoginState } from '@/hooks/usePlanCreation'
import { PATHS } from '@/router/screens'
import { ApiError, CLIENT_ERROR_MESSAGES } from '@/services/api/errors'
import { getSessionAccount } from '@/services/auth/tokenSession'
import { isTrialAccountInfo } from '@/store/accountInfo'
import { Scene } from '@/components/common/Scene'
import './auth.css'

const SERVER_FIELDS: Record<string, SignupField> = {
  loginId: 'loginId',
  password: 'password',
  nickname: 'nickname',
}

export default function SignupPage() {
  const navigate = useNavigate()
  const { announce } = useFeedback()
  const next = nextPathOf(useLocation().state)
  const { loggedIn } = useLoginState()
  const { signup, convertTrial } = useAuthActions()
  const trial = isTrialAccountInfo(getSessionAccount())
  const ids = { loginId: useId(), password: useId(), confirm: useId(), nickname: useId(), agree: useId() }
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [nickname, setNickname] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [errors, setErrors] = useState<SignupErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // 이미 회원이면 가입 화면이 필요 없음. 체험판은 남아서 회원으로 바꿈
  // (가입·전환을 보내는 동안 busy라서, 세션이 바뀐 순간 이 화면이 먼저 10으로 옮겨 가지 않음)
  if (loggedIn && !trial && !busy) return <Navigate to={PATHS.today} replace />

  const fieldIdOf = (field: SignupField) => (field === 'passwordConfirm' ? ids.confirm : ids[field])
  const focusFirst = (found: SignupErrors) => {
    const first = (['loginId', 'password', 'passwordConfirm', 'nickname', 'agree'] as const).find((f) => found[f])
    if (first) window.setTimeout(() => document.getElementById(fieldIdOf(first))?.focus(), 0)
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const found = validateSignup({ loginId, password, passwordConfirm, nickname, agreed })
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length > 0) {
      announce(Object.values(found)[0] ?? '')
      focusFirst(found)
      return
    }
    setBusy(true)
    const fields = { loginId, password, nickname }
    const run = trial
      ? convertTrial(fields).then(() => navigate(next ?? PATHS.today, { replace: true, state: { navDir: 'fade' } }))
      : signup(fields).then(() => navigate(next ?? PATHS.planDays, { replace: true, state: { navDir: 'forward' } }))
    run.catch((error: unknown) => {
      setBusy(false)
      const err = error instanceof ApiError ? error : null
      if (err?.code === 'LOGIN_ID_TAKEN') {
        const next = { loginId: err.message }
        setErrors(next)
        focusFirst(next)
        return
      }
      if (err?.code === 'ALREADY_MEMBER') {
        navigate(PATHS.today, { replace: true })
        return
      }
      if (err?.code === 'VALIDATION_ERROR' && err.details.length > 0) {
        const next: SignupErrors = {}
        for (const d of err.details) {
          const field = SERVER_FIELDS[d.field]
          if (field) next[field] = d.reason
        }
        if (Object.keys(next).length > 0) {
          setErrors(next)
          focusFirst(next)
          return
        }
      }
      setFormError(err && err.status !== 0 ? err.message : CLIENT_ERROR_MESSAGES.NETWORK_ERROR)
    })
  }

  const field = (key: SignupField) => errors[key]
  const describedBy = (key: SignupField, hint?: string) => [field(key) ? `${fieldIdOf(key)}-err` : null, hint].filter(Boolean).join(' ') || undefined

  return (
    <>
      <AppHeader title={trial ? '회원으로 바꾸기' : '회원가입'} back="history" historyFallback={PATHS.start} />
      <main id="main" className="page stack-xxl" aria-busy={busy || undefined}>
        {trial && (
          <div className="card-guide t-body2">
            <Icon name="info" size={20} />
            <p className="card-guide__body">회원이 되어도 지금까지 기록이 그대로 이어져요.</p>
          </div>
        )}
        <Scene name="signup" />
        <Link className="btn btn-secondary" to={PATHS.login} state={{ navDir: 'forward', next }}>
          이미 계정이 있어요 · 로그인
        </Link>
        <form id="signup-form" className="auth-form stack-l" onSubmit={onSubmit} noValidate>
          <div>
            <label className="field-label" htmlFor={ids.loginId}>
              아이디
            </label>
            <div className={`field${field('loginId') ? ' is-error' : ''}`}>
              <input
                id={ids.loginId}
                name="loginId"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={20}
                value={loginId}
                aria-invalid={field('loginId') ? true : undefined}
                aria-describedby={describedBy('loginId', `${ids.loginId}-help`)}
                onChange={(e) => setLoginId(e.target.value)}
                onBlur={() => loginId !== '' && setErrors((p) => ({ ...p, loginId: checkLoginId(loginId) ?? undefined }))}
              />
            </div>
            <p className="field-help" id={`${ids.loginId}-help`}>
              영문·숫자·밑줄(_) 4 ~ 20자
            </p>
            <FieldError id={`${ids.loginId}-err`} text={field('loginId')} />
          </div>
          <div>
            <label className="field-label" htmlFor={ids.password}>
              비밀번호
            </label>
            <div className={`field${field('password') ? ' is-error' : ''}`}>
              <input
                id={ids.password}
                name="password"
                type="password"
                autoComplete="new-password"
                maxLength={64}
                value={password}
                aria-invalid={field('password') ? true : undefined}
                aria-describedby={describedBy('password', `${ids.password}-help`)}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <p className="field-help" id={`${ids.password}-help`}>
              영문과 숫자를 함께 8 ~ 64자
            </p>
            <FieldError id={`${ids.password}-err`} text={field('password')} />
          </div>
          <div>
            <label className="field-label" htmlFor={ids.confirm}>
              비밀번호 다시
            </label>
            <div className={`field${field('passwordConfirm') ? ' is-error' : ''}`}>
              <input
                id={ids.confirm}
                name="passwordConfirm"
                type="password"
                autoComplete="new-password"
                maxLength={64}
                value={passwordConfirm}
                aria-invalid={field('passwordConfirm') ? true : undefined}
                aria-describedby={describedBy('passwordConfirm')}
                onChange={(e) => setPasswordConfirm(e.target.value)}
              />
            </div>
            <FieldError id={`${ids.confirm}-err`} text={field('passwordConfirm')} />
          </div>
          <div>
            <label className="field-label" htmlFor={ids.nickname}>
              닉네임
            </label>
            <div className={`field${field('nickname') ? ' is-error' : ''}`}>
              <input
                id={ids.nickname}
                name="nickname"
                type="text"
                autoComplete="nickname"
                maxLength={10}
                value={nickname}
                aria-invalid={field('nickname') ? true : undefined}
                aria-describedby={describedBy('nickname', `${ids.nickname}-help`)}
                onChange={(e) => setNickname(e.target.value)}
              />
            </div>
            <p className="field-help" id={`${ids.nickname}-help`}>
              한글·영문·숫자 2 ~ 10자. 반 챌린지에서 다른 사람에게 보여요
            </p>
            <FieldError id={`${ids.nickname}-err`} text={field('nickname')} />
          </div>
          <div>
            <label className="check-row card-press">
              <input
                id={ids.agree}
                type="checkbox"
                name="agreePolicy"
                checked={agreed}
                aria-describedby={describedBy('agree')}
                onChange={(e) => setAgreed(e.target.checked)}
              />
              <span className="check-mark">
                <Icon name="check" />
              </span>
              <span>개인정보 처리방침에 동의해요 (필수)</span>
            </label>
            <Link className="policy-link" to={PATHS.privacy} state={{ navDir: 'forward' }}>
              개인정보 처리방침 보기
              <Icon name="chevronRight" size={16} />
            </Link>
            <FieldError id={`${ids.agree}-err`} text={field('agree')} />
          </div>
          <p className="t-body2 t-sub">이메일은 받지 않아서 비밀번호를 잊으면 찾을 수 없어요. 꼭 기억해 두세요.</p>
        </form>
      </main>
      <BottomCta>
        <FieldError id="signup-form-err" text={formError ?? undefined} />
        <button type="submit" form="signup-form" className={`btn btn-primary${busy ? ' is-busy' : ''}`} aria-disabled={busy || undefined}>
          {trial ? '회원으로 바꾸기' : '가입하기'}
        </button>
      </BottomCta>
    </>
  )
}

function FieldError({ id, text }: { id: string; text?: string }) {
  return (
    <p className="error-text" id={id} role="alert">
      {text && (
        <>
          <Icon name="alert" />
          <span>{text}</span>
        </>
      )}
    </p>
  )
}
