/**
 * 21 내 정보 (탭 4, UFR-PREP-020 · 025 · 040 · 410, uiux 4-21)
 * - 위쪽 줄: 카카오 또는 구글 중 가입한 쪽 (D-24: ID 토큰 identities, dev는 DEV_LOGIN_PROVIDER). 로그아웃은 두지 않음
 * - 예정일 하루 전 알림 스위치 (P15). 켬 = 휴대폰 알림 허락 → 기기 토큰 → P15 받음. 안 되는 기기는 안내만 (D-25)
 *   끔 = P15 안 받음 (예약된 알림 취소, NFR-S8). 휴대폰 설정에서 막혀 있으면 한 줄 안내
 * - 개인정보 처리방침(05) · 탈퇴하기(22, 빨강) · 앱 버전
 */
import { useState } from 'react'
import { Link } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon, IconMark } from '@/components/common/Icon'
import { ReviewEntry } from '@/components/common/ReviewEntry'
import { getAppVersion } from '@/config/runtime'
import { useNotificationConsent } from '@/hooks/useReview'
import { reviewEntryText, useStartReview } from '@/hooks/useStartReview'
import { useTodayView } from '@/hooks/useToday'
import { PATHS } from '@/router/screens'
import { ApiError, CLIENT_ERROR_MESSAGES } from '@/services/api/errors'
import { isDeviceNotificationDenied, PUSH_FAILED_TEXT, PUSH_UNSUPPORTED_TEXT, requestPushToken } from '@/services/device/push'
import { getLoginProvider, isTrialAccount, LOGIN_PROVIDER_LABEL } from '@/store/accountInfo'
import './MePage.css'

export default function MePage() {
  const view = useTodayView()
  const { today, review } = view
  const startReview = useStartReview()
  const { toast, announce } = useFeedback()
  const consent = useNotificationConsent()
  const provider = getLoginProvider()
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

  return (
    <>
      <AppHeader title="내 정보" big />
      <main id="main" className="page stack-xxl">
        {review && <ReviewEntry {...reviewEntryText(review)} onStart={() => startReview(review)} />}
        <p className="t-body1 account-line">
          <IconMark name="user" badge={32} tone="neutral" />
          <span>{isTrialAccount() ? '이 기기 체험 계정' : provider ? `${LOGIN_PROVIDER_LABEL[provider]} 계정으로 가입했어요` : '소셜 계정으로 가입했어요'}</span>
        </p>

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
          <Link className="row-btn" to={PATHS.privacy} state={{ navDir: 'forward' }}>
            <IconMark name="fileText" size={20} />
            <span className="row-btn__label">개인정보 처리방침</span>
            <Icon name="chevronRight" />
          </Link>
        </div>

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
    </>
  )
}
