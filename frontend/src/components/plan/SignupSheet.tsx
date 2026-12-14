/**
 * 04 가입 안내 아래 창 (UFR-PREP-020 · 025, uiux 4-4)
 * - 03 "판 시작"(가입 전) 또는 01 "이미 가입했어요 · 로그인"(다시 로그인)에서 열림
 * - 만 14세 확인 전에는 두 로그인 버튼이 흐림. 누르면 화면 읽기로 "먼저 확인해 주세요"만 알림
 * - 카카오 위 · 구글 아래, 같은 크기 (두 회사 지침 색). 카카오톡 안 화면에서 구글을 누르면 안내 카드
 * - 체험 계정(dev + DEV_USER_SUB=per-device): 소셜 단추 대신 "체험 계정으로 시작하기" 하나
 * - 쓸 수 있는 곳만 보임 (cognito에서 COGNITO_IDP_KAKAO가 빈 값이면 구글 단추 하나)
 * - "만 14세 미만이에요": 창 안 내용이 바뀌고 닫기만 남음
 */
import { useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { Sheet } from '@/components/common/Sheet'
import { getAuthMode, getEnabledLoginProviders } from '@/config/runtime'
import { isPerDeviceSub } from '@/store/devSub'
import { PATHS } from '@/router/screens'
import { isKakaoInAppBrowser, kakaoExternalOpenUrl, type LoginProvider } from '@/services/auth/login'

export type SignupMode = 'signup' | 'relogin'

interface SignupSheetProps {
  open: boolean
  mode: SignupMode
  /** 둘러본 판 한 줄 ("고른 먹을 날 5일 · 5통은 그대로 이어져요.") — signup만 */
  summary?: string
  /** 로그인 실패 · 취소 · 판 시작 실패 문구 */
  errorText?: string | null
  busy?: boolean
  onDismiss: () => void
  onLogin: (provider: LoginProvider) => void
}

const AGE_FIRST = '만 14세 이상인지 먼저 확인해 주세요'

function KakaoSymbol() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M12 3C6.48 3 2 6.58 2 11c0 2.83 1.84 5.31 4.6 6.72l-1.17 4.3c-.1.38.33.68.66.46l5.12-3.4c.26.02.52.03.79.03 5.52 0 10-3.58 10-8S17.52 3 12 3z"
      />
    </svg>
  )
}

/** 구글 표준 색 G 로고 (흑백 로고 금지, style-guide 1-4) */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

export function SignupSheet({ open, mode, summary, errorText, busy, onDismiss, onLogin }: SignupSheetProps) {
  const titleId = useId()
  const subId = useId()
  const whyId = useId()
  const { announce } = useFeedback()
  const [over14, setOver14] = useState(false)
  const [under14, setUnder14] = useState(false)
  const [inApp, setInApp] = useState(false)
  const under14Title = useRef<HTMLHeadingElement>(null)
  const providers = getEnabledLoginProviders()
  const trial = getAuthMode() === 'dev' && isPerDeviceSub()
  const hasKakao = providers.includes('kakao')
  const hasGoogle = providers.includes('google')

  const reset = () => {
    setUnder14(false)
    setInApp(false)
  }

  const press = (provider: LoginProvider) => {
    if (!over14) {
      announce(AGE_FIRST)
      return
    }
    if (busy) return
    if (provider === 'google' && isKakaoInAppBrowser()) {
      setInApp(true)
      return
    }
    onLogin(provider)
  }

  return (
    <Sheet open={open} onDismiss={onDismiss} onClosed={reset} labelledBy={titleId} className="login-sheet">
      {!under14 ? (
        <div aria-describedby={mode === 'signup' ? subId : undefined}>
          <p className="error-text login-msg" role="alert">
            {errorText && (
              <>
                <Icon name="alert" />
                <span>{errorText}</span>
              </>
            )}
          </p>
          {inApp && (
            <div className="card-guide inapp-card t-body2">
              <Icon name="info" size={20} />
              <div className="card-guide__body">
                <p>카카오톡 안에서는 구글 로그인이 안 될 수 있어요. 휴대폰 인터넷 앱으로 열어 주세요</p>
                <p>고른 날은 다시 골라야 할 수 있어요</p>
                <a className="btn btn-secondary" href={kakaoExternalOpenUrl(window.location.href)}>
                  인터넷 앱으로 열기
                </a>
                {!trial && hasKakao && (
                  <button type="button" className="btn btn-text" onClick={() => setInApp(false)}>
                    카카오로 로그인할게요
                  </button>
                )}
              </div>
            </div>
          )}
          <h2 className="sheet__title" id={titleId}>
            {mode === 'signup' ? (
              <>
                판을 저장하려면
                <br />한 번만 가입해 주세요
              </>
            ) : (
              '다시 로그인해 주세요'
            )}
          </h2>
          {mode === 'signup' && summary && (
            <p className="t-body2 t-sub" id={subId}>
              {summary}
            </p>
          )}
          <label className="check-row card-press">
            <input type="checkbox" name="age14" checked={over14} onChange={(e) => setOver14(e.target.checked)} />
            <span className="check-mark">
              <Icon name="check" />
            </span>
            <span>만 14세 이상이에요 (필수)</span>
          </label>
          <div className="card-guide t-body2">
            <Icon name="fileText" size={20} />
            <div className="card-guide__body">
              {trial ? (
                <>
                  <p>
                    <b>이 브라우저에만 기록이 남아요</b>
                  </p>
                  <p>브라우저를 바꾸거나 기록을 지우면 처음부터 시작해요.</p>
                </>
              ) : (
                <>
                  <p>
                    <b>받는 정보: 소셜 계정 고유 번호 하나</b>
                  </p>
                  <p>이름·이메일·사진·전화번호는 받지 않아요.</p>
                </>
              )}
            </div>
          </div>
          <Link className="policy-link" to={PATHS.privacy} state={{ navDir: 'forward' }}>
            개인정보 처리방침 보기
            <Icon name="chevronRight" size={16} />
          </Link>
          <div className="sheet__actions">
            <div className="login-btns">
              {trial && (
                <button
                  type="button"
                  className={`btn btn-login btn-login--trial${busy ? ' is-busy' : ''}`}
                  aria-disabled={!over14 || undefined}
                  aria-describedby={whyId}
                  onClick={() => press('google')}
                >
                  체험 계정으로 시작하기
                </button>
              )}
              {!trial && providers.length === 0 && <p className="t-body2 t-sub">로그인 설정이 아직 준비되지 않았어요</p>}
              {!trial && hasKakao && (
                <button
                  type="button"
                  className={`btn btn-login btn-login--kakao${busy ? ' is-busy' : ''}`}
                  aria-disabled={!over14 || undefined}
                  aria-describedby={whyId}
                  onClick={() => press('kakao')}
                >
                  <KakaoSymbol />
                  카카오 로그인
                </button>
              )}
              {!trial && hasGoogle && (
                <button
                  type="button"
                  className={`btn btn-login btn-login--google${busy ? ' is-busy' : ''}`}
                  aria-disabled={!over14 || undefined}
                  aria-describedby={whyId}
                  onClick={() => press('google')}
                >
                  <GoogleLogo />
                  Google 계정으로 계속하기
                </button>
              )}
            </div>
            <span className="sr-only" id={whyId}>
              {over14 ? '' : `누를 수 없음, ${AGE_FIRST}`}
            </span>
            <button
              type="button"
              className="btn btn-text is-sub"
              onClick={() => {
                setUnder14(true)
                window.setTimeout(() => under14Title.current?.focus(), 0)
              }}
            >
              만 14세 미만이에요
            </button>
          </div>
        </div>
      ) : (
        <div>
          <h2 className="sheet__title" id={titleId} tabIndex={-1} ref={under14Title}>
            만 14세 미만은 가입하고 이용할 수 없어요
          </h2>
          <div className="sheet__actions">
            <button type="button" className="btn btn-text" data-sheet-close>
              닫기
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
