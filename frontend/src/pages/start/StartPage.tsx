/**
 * 01 첫 화면 (UFR-PREP-010 · 020 · 025, uiux 4-1)
 * - 가입 벽 없음: 로그인 버튼을 늘어놓지 않고 "첫 판 둘러보기"로 02 (서버 호출 0건)
 * - 둘러본 값이 기기에 있으면 "둘러보던 판 이어서 보기" (통 수까지 정했으면 03, 아니면 02)
 * - 이 기기에 로그인이 남아 있으면 01을 건너뛰고 10 오늘
 * - "이미 가입했어요 · 로그인": 04를 다시 로그인 모습으로 엶. 성공하면 10 (지난 기록 없는 새 계정이면 02)
 * - 로그인이 풀렸는데 못 보낸 체크가 남아 있으면 위쪽 한 줄
 * - 알림 띠 "다시 로그인"으로 왔으면(state.relogin, M6) 다시 로그인 창을 연 채 보임
 */
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { BottomCta } from '@/components/common/BottomCta'
import { IconMark, Icon } from '@/components/common/Icon'
import { SignupSheet } from '@/components/plan/SignupSheet'
import { useAccountKind, useLogin, useLoginState, usePendingOutboxCount } from '@/hooks/usePlanCreation'
import type { StartPageState } from '@/hooks/useRelogin'
import markUrl from '@/assets/mealroutine-mark.svg'
import { SERVICE_NAME } from '@/config/service'
import { PATHS } from '@/router/screens'
import { loginErrorText, type LoginProvider } from '@/services/auth/login'
import { loadPlanDraft } from '@/services/device/planDraft'
import { useAppear } from '@/utils/motion'
import firstImage from '@/assets/images/g1-first.jpg'
import '../planNew/PlanNew.css'

const LOGIN_FAILED = '로그인이 되지 않았어요. 다시 눌러 주세요'

export default function StartPage() {
  const navigate = useNavigate()
  const { loggedIn, refresh } = useLoginState()
  const login = useLogin()
  const accountKind = useAccountKind()
  const pending = usePendingOutboxCount(!loggedIn)
  const appearing = useAppear() ? '' : undefined
  const [draft] = useState(loadPlanDraft)
  const relogin = !!(useLocation().state as StartPageState | null)?.relogin
  const [sheetOpen, setSheetOpen] = useState(relogin)
  const [sheetError, setSheetError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (loggedIn && !sheetOpen && !busy) return <Navigate to={PATHS.today} replace />

  const hasDraft = !!draft && draft.mealDates.length > 0
  const onBrowse = () =>
    navigate(hasDraft && draft?.containerCount ? PATHS.planCount : PATHS.planDays, { state: { navDir: 'forward' } })

  const onLogin = (provider: LoginProvider) => {
    setBusy(true)
    setSheetError(null)
    login(provider, { kind: 'relogin', over14Confirmed: true })
      .then(async (r) => {
        if (r !== 'done') return
        refresh()
        const kind = await accountKind()
        navigate(kind === 'new' ? PATHS.planDays : PATHS.today, { replace: true, state: { navDir: 'fade' } })
      })
      .catch((e) => {
        setBusy(false)
        setSheetError(loginErrorText(e, LOGIN_FAILED))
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
        <img className="illust illust--wide" src={firstImage} alt="" width={350} height={200} />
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
            <span className="note">가입 없이 바로</span>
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
      </main>
      <BottomCta>
        <button type="button" className="btn btn-primary" onClick={onBrowse}>
          {hasDraft ? '둘러보던 판 이어서 보기' : '첫 판 둘러보기'}
        </button>
        <button
          type="button"
          className="btn btn-text"
          onClick={() => {
            setSheetError(null)
            setSheetOpen(true)
          }}
        >
          이미 가입했어요 · 로그인
        </button>
        <Link className="btn btn-text is-sub" to={PATHS.privacy} state={{ navDir: 'forward' }}>
          개인정보 처리방침
        </Link>
      </BottomCta>
      <SignupSheet
        open={sheetOpen}
        mode="relogin"
        errorText={sheetError}
        busy={busy}
        onDismiss={() => setSheetOpen(false)}
        onLogin={onLogin}
      />
    </>
  )
}
