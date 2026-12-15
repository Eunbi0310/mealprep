/**
 * 21 내 정보 (탭 4, UFR-PREP-020 · 025 · 040 · 410, uiux 4-21, v1.1)
 * - 위쪽 계정 칸: 회원은 "닉네임 (아이디)", 체험판은 "체험판" + 회원으로 바꾸기(23, 기록 그대로 이어 감) · 로그인(24, 이미 계정이 있을 때, H-5). P29로 새로 받아 보임
 * - 로그아웃(A05): 회원은 바로, 체험판은 "되돌릴 수 없어요" 확인 창을 먼저 (로그아웃하면 이 기록으로 다시 못 들어옴, D-55)
 * - 예정일 하루 전 알림 스위치 (P15). 켬 = 휴대폰 알림 허락 → 기기 토큰 → P15 받음. 안 되는 기기는 안내만 (D-25)
 *   끔 = P15 안 받음 (예약된 알림 취소, NFR-S8). 휴대폰 설정에서 막혀 있으면 한 줄 안내
 * - 개인정보 처리방침(05) · 탈퇴하기(22, 빨강) · 앱 버전
 */
import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon, IconMark } from '@/components/common/Icon'
import { ProfileAvatar } from '@/components/common/ProfileAvatar'
import { ReviewEntry } from '@/components/common/ReviewEntry'
import { Sheet } from '@/components/common/Sheet'
import { ProfileSheet } from '@/components/me/ProfileSheet'
import { getAppVersion } from '@/config/runtime'
import { useAuthActions } from '@/hooks/useAuthActions'
import { useMyAccount } from '@/hooks/useProfile'
import { useNotificationConsent } from '@/hooks/useReview'
import { reviewEntryText, useStartReview } from '@/hooks/useStartReview'
import { useTodayView } from '@/hooks/useToday'
import { PATHS } from '@/router/screens'
import { ApiError, CLIENT_ERROR_MESSAGES } from '@/services/api/errors'
import { isDeviceNotificationDenied, PUSH_FAILED_TEXT, PUSH_UNSUPPORTED_TEXT, requestPushToken } from '@/services/device/push'
import { accountLabel, isTrialAccountInfo } from '@/store/accountInfo'
import './MePage.css'

export default function MePage() {
  const view = useTodayView()
  const { today, review } = view
  const startReview = useStartReview()
  const { toast, announce } = useFeedback()
  const consent = useNotificationConsent()
  const navigate = useNavigate()
  const { logout } = useAuthActions()
  const logoutTitleId = useId()
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [logoutBusy, setLogoutBusy] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  // 계정·프로필: 로그인할 때 받은 값을 먼저 보이고, P29로 새로 받아 맞춤 (G-2 프로필 포함, hooks/useProfile)
  const { account } = useMyAccount()
  const [profileOpen, setProfileOpen] = useState(false)
  const trial = isTrialAccountInfo(account)
  const version = getAppVersion()
  const serverOn = today?.notificationStatus === 'ACCEPTED'
  // 스위치는 누른 즉시 바뀌고, 실패하면 서버 값으로 돌아감
  const [local, setLocal] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [deviceDenied, setDeviceDenied] = useState(isDeviceNotificationDenied)
  const on = local ?? serverOn

  const fail = (message: string) => {
    setLocal(null)
    toast(message)
    announce(message)
  }

  const onToggle = async (next: boolean) => {
    if (busy) return
    setBusy(true)
    setLocal(next)
    try {
      if (!next) {
        await consent.mutateAsync({ accepted: false, deviceToken: null })
        toast('예정일 하루 전 알림을 껐어요')
        return
      }
      const result = await requestPushToken()
      if (result.kind === 'unsupported') return fail(PUSH_UNSUPPORTED_TEXT)
      if (result.kind === 'denied') {
        setDeviceDenied(true)
        return fail('휴대폰 설정에서 알림이 꺼져 있어요')
      }
      if (result.kind === 'failed') return fail(PUSH_FAILED_TEXT)
      await consent.mutateAsync({ accepted: true, deviceToken: result.token })
      toast('예정일 하루 전 알림을 켰어요')
    } catch (e) {
      fail(e instanceof ApiError ? e.message : CLIENT_ERROR_MESSAGES.UNKNOWN_ERROR)
    } finally {
      setBusy(false)
    }
  }

  const doLogout = async () => {
    if (logoutBusy) return
    setLogoutBusy(true)
    setLogoutError(null)
    try {
      await logout()
      setLogoutOpen(false)
      navigate(PATHS.start, { replace: true, state: { navDir: 'fade' } })
    } catch (e) {
      setLogoutBusy(false)
      setLogoutError(e instanceof ApiError && e.status !== 0 ? e.message : CLIENT_ERROR_MESSAGES.NETWORK_ERROR)
    }
  }
  const onLogoutPress = () => {
    setLogoutError(null)
    if (trial) setLogoutOpen(true)
    else void doLogout()
  }

  return (
    <>
      <AppHeader title="내 정보" big />
      <main id="main" className="page stack-xxl">
        {review && <ReviewEntry {...reviewEntryText(review)} onStart={() => startReview(review)} />}
        <section className="card-info stack-s" aria-labelledby="account-title">
          <button type="button" className="account-profile" id="account-title" onClick={() => setProfileOpen(true)}>
            <ProfileAvatar profile={account?.profile} nickname={account?.nickname} size={48} />
            <span className="account-profile__text">
              <span className="t-body1">{accountLabel(account)}</span>
              <span className="account-profile__hint">프로필 그림 바꾸기</span>
            </span>
            <Icon name="chevronRight" />
          </button>
          {trial && (
            <>
              <p className="t-body2 t-sub">체험판은 이 브라우저에만 기록이 남아요. 회원이 되면 지금 기록이 그대로 이어져요.</p>
              <Link className="btn btn-secondary" to={PATHS.signup} state={{ navDir: 'forward' }}>
                회원으로 바꾸기
              </Link>
              <Link className="btn btn-text is-wide" to={PATHS.login} state={{ navDir: 'forward' }}>
                이미 계정이 있어요 · 로그인
              </Link>
            </>
          )}
        </section>

        <section aria-labelledby="notify-title" className="stack-s">
          <h2 className="section-title" id="notify-title">
            알림
          </h2>
          <div className="card-list notify-card">
            <div className="switch-row">
              <span className="with-icon">
                <IconMark name="bell" size={20} />
                <span id="sw-due-label">예정일 하루 전 알림</span>
              </span>
              <label className="switch">
                <input
                  type="checkbox"
                  role="switch"
                  aria-labelledby="sw-due-label"
                  checked={on}
                  aria-busy={busy || undefined}
                  disabled={view.isLoading}
                  onChange={(e) => void onToggle(e.target.checked)}
                />
                <span className="switch__track" aria-hidden="true" />
                <span className="switch__text" aria-hidden="true">
                  {on ? '켬' : '끔'}
                </span>
              </label>
            </div>
            {deviceDenied && <p className="device-off">휴대폰 설정에서 알림이 꺼져 있어요</p>}
          </div>
          <div className="card-guide">
            <IconMark name="info" size={20} />
            <p className="card-guide__body t-body2">알림은 하루에 한 번까지만 보내요.</p>
          </div>
        </section>

        <div className="row-list card-list">
          <Link className="row-btn" to={PATHS.guide} state={{ navDir: 'forward' }}>
            <IconMark name="info" size={20} />
            <span className="row-btn__label">사용 방법 보기</span>
            <Icon name="chevronRight" />
          </Link>
          <Link className="row-btn" to={PATHS.privacy} state={{ navDir: 'forward' }}>
            <IconMark name="fileText" size={20} />
            <span className="row-btn__label">개인정보 처리방침</span>
            <Icon name="chevronRight" />
          </Link>
        </div>

        <div className="row-list card-list">
          <button type="button" className="row-btn" aria-busy={logoutBusy || undefined} onClick={onLogoutPress}>
            <IconMark name="logOut" size={20} />
            <span className="row-btn__label">로그아웃</span>
            <Icon name="chevronRight" />
          </button>
        </div>
        {logoutError && !logoutOpen && (
          <p className="error-text" role="alert">
            <Icon name="alert" />
            <span>{logoutError}</span>
          </p>
        )}

        <div>
          <div className="row-list card-list">
            <Link className="row-btn is-danger" to={PATHS.withdraw} state={{ navDir: 'forward' }}>
              <IconMark name="userX" size={20} />
              <span className="row-btn__label">탈퇴하기</span>
              <Icon name="chevronRight" />
            </Link>
          </div>
          {version && <p className="version">앱 버전 {version}</p>}
        </div>
      </main>
      <ProfileSheet open={profileOpen} onClose={() => setProfileOpen(false)} account={account} trial={trial} />
      <Sheet open={logoutOpen} onDismiss={() => !logoutBusy && setLogoutOpen(false)} labelledBy={logoutTitleId} className="login-sheet">
        <div>
          <h2 className="sheet__title" id={logoutTitleId}>
            로그아웃하면 이 기록으로
            <br />
            다시 들어올 수 없어요
          </h2>
          <p className="t-body2 t-sub">체험판은 이 브라우저에만 기록이 남아요. 지금 회원으로 바꾸면 기록을 지키면서 다시 들어올 수 있어요.</p>
          <p className="error-text" role="alert">
            {logoutError && (
              <>
                <Icon name="alert" />
                <span>{logoutError}</span>
              </>
            )}
          </p>
          <div className="sheet__actions">
            <Link className="btn btn-primary" to={PATHS.signup} state={{ navDir: 'forward' }}>
              회원으로 바꾸기
            </Link>
            <button type="button" className={`btn btn-danger${logoutBusy ? ' is-busy' : ''}`} aria-disabled={logoutBusy || undefined} onClick={() => void doLogout()}>
              그래도 로그아웃
            </button>
            <button type="button" className="btn btn-text is-sub" data-sheet-close>
              닫기
            </button>
          </div>
        </div>
      </Sheet>
    </>
  )
}
