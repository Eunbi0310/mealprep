/**
 * 01 첫 화면 (UFR-PREP-010 · 020 · 025, uiux 4-1, v1.1)
 * - 단추 3개: 회원가입(23) · 로그인(24) · 체험판으로 진행(04 아래 창 → 처리방침 동의 → A03 → 02)
 * - 이 기기에 로그인이 남아 있으면(앱을 열 때 A04 성공) 01을 건너뛰고 10 오늘
 * - 로그인이 풀렸는데 못 보낸 체크가 남아 있으면 위쪽 한 줄
 * - 알림 띠 "다시 로그인"으로 왔으면(state.relogin) 못 보낸 체크 안내와 함께 그대로 01을 보임
 */
import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { BottomCta } from '@/components/common/BottomCta'
import { IconMark, Icon } from '@/components/common/Icon'
import { SignupSheet } from '@/components/plan/SignupSheet'
import { useAuthActions } from '@/hooks/useAuthActions'
import { useLoginState, usePendingOutboxCount } from '@/hooks/usePlanCreation'
import markUrl from '@/assets/mealroutine-mark.svg'
import { SERVICE_NAME } from '@/config/service'
import { PATHS } from '@/router/screens'
import { ApiError, CLIENT_ERROR_MESSAGES } from '@/services/api/errors'
import { useAppear } from '@/utils/motion'
import { Scene } from '@/components/common/Scene'
import '../planNew/PlanNew.css'

const TRIAL_FAILED = '체험판을 시작하지 못했어요. 다시 눌러 주세요'

export default function StartPage() {
  const navigate = useNavigate()
  const { loggedIn } = useLoginState()
  const { startTrial } = useAuthActions()
  const pending = usePendingOutboxCount(!loggedIn)
  const appearing = useAppear() ? '' : undefined
  const [sheetOpen, setSheetOpen] = useState(false)
  const [sheetError, setSheetError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (loggedIn && !busy) return <Navigate to={PATHS.today} replace />

  const onTrial = () => {
    setBusy(true)
    setSheetError(null)
    startTrial()
      .then(() => {
        setSheetOpen(false)
        // 체험판은 새 계정이라 02 먹을 날 고르기부터 (회원 줄은 서버가 이미 만들었음)
        navigate(PATHS.planDays, { replace: true, state: { navDir: 'forward' } })
      })
      .catch((e: unknown) => {
        setBusy(false)
        setSheetError(e instanceof ApiError && e.status !== 0 ? e.message || TRIAL_FAILED : CLIENT_ERROR_MESSAGES.NETWORK_ERROR)
      })
  }

  return (
    <>
      <main id="main" className="page stack-xxl" data-appear={appearing}>
        {(pending.data ?? 0) > 0 && (
          <p className="card-info t-body2 pending-note">
            <Icon name="cloud" size={20} />
            <span>로그인하면 보내지 못한 체크 {pending.data}개를 이어서 보내요</span>
          </p>
        )}
        <p className="start-brand">
          <img src={markUrl} alt="" width={34} height={16} />
          {SERVICE_NAME}
        </p>
        <Scene name="start" />
        <section aria-labelledby="hero-title">
          <h1 id="hero-title" className="t-hero">
            만든 도시락,
            <br />
            <strong>마지막 통까지.</strong>
          </h1>
          <p className="t-body1 hero-sub">먹을 날을 고르면 몇 통 만들지 알려 드려요.</p>
        </section>
        <ol className="steps card-hero" aria-label="이렇게 써요">
          <li>
            <IconMark name="calendarCheck" badge={40} />
            <span className="no">01</span>
            <span className="what">먹을 날 고르기</span>
            <span className="note">몇 통 만들지 안내</span>
          </li>
          <li>
            <IconMark name="lunchbox" badge={40} />
            <span className="no">02</span>
            <span className="what">매 끼니 한 번 누르기</span>
            <span className="note">하루 10초</span>
          </li>
          <li>
            <IconMark name="history" badge={40} />
            <span className="no">03</span>
            <span className="what">판 끝에 돌아보기</span>
            <span className="note">다음 판 통 수</span>
          </li>
        </ol>
        <Link className="policy-link start-policy" to={PATHS.privacy} state={{ navDir: 'forward' }}>
          개인정보 처리방침
          <Icon name="chevronRight" size={16} />
        </Link>
      </main>
      <BottomCta spaced>
        <Link className="btn btn-primary" to={PATHS.signup} state={{ navDir: 'forward' }}>
          회원가입
        </Link>
        <Link className="btn btn-secondary" to={PATHS.login} state={{ navDir: 'forward' }}>
          로그인
        </Link>
        <button
          type="button"
          className="btn btn-text"
          onClick={() => {
            setSheetError(null)
            setSheetOpen(true)
          }}
        >
          체험판으로 진행
        </button>
      </BottomCta>
      <SignupSheet open={sheetOpen} errorText={sheetError} busy={busy} onDismiss={() => setSheetOpen(false)} onStart={onTrial} />
    </>
  )
}
