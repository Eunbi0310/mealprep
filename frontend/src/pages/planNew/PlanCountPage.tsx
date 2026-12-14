/**
 * 03 통 수 정하기 (UFR-PREP-070 · 075 · 100 · 340 · 430, uiux 4-3)
 * - 안내 카드: 규칙 1 · 4는 회색 + i, 2 · 3 · 5(나만의 기준)는 연한 라임 + 과녁
 * - 수 맞추기 + 통 수 그림 줄. 안내 통 수와 달라도 그대로 받음. 범위 밖은 받지 않음
 * - 판 시작: 가입 전이면 04 가입 안내 아래 창 → 로그인 → 이어서 P06 (동의 값과 함께). 가입 뒤면 바로 P06
 * - 진행 중인 판이 있으면(P03 inProgressPlanId 또는 P06 409) 버튼 대신 안내 + "오늘로 가기"
 *   P03은 들어올 때마다 새로 받고, 새 값이 오기 전에는 받아 둔 값(지난 판 때 값일 수 있음)으로 막지 않음 (GAP-13).
 *   방금 판 시작에 성공한 뒤 다시 받은 P03(진행 중 = 내 새 판)으로도 막지 않음 (08로 넘어가는 동안 깜빡임 없음)
 * - 성공: "판을 시작했어요" 0.8초 → 08 만든 통 기록 (06 레시피 고르기는 조건부라 v1.0에서 건너뜀)
 * - 끊긴 채 판 시작(요청이 연결을 기다리는 중, 제품 검증 1차 M1): 단추 "•••"만 두지 않고 단추 위 회색 안내 한 줄
 *   "인터넷이 연결되면 바로 저장돼요". 다시 연결되면 지금처럼 저절로 저장 · 08 (같은 멱등 키라 판은 1개). 기다리는 동안 다시 눌러도 안 보냄
 * - 판 시작 401(로그인 풀림 · 탈퇴 뒤 남은 로그인): 알림 띠에 "다시 로그인" 단추 → 01 다시 로그인 (M6)
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { BottomCta } from '@/components/common/BottomCta'
import { BoxIcons } from '@/components/common/BoxIcons'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { Stepper } from '@/components/common/Stepper'
import { SignupSheet } from '@/components/plan/SignupSheet'
import { FIRST_PLAN_DEFAULTS, GUIDE_RULE_LOAD_FAILED } from '@/config/planDefaults'
import { rangeErrorText, rangeHelpText } from '@/domain/plan/containerCount'
import { defaultMealDates, guideOf, keepPickableDays } from '@/domain/plan/planDraft'
import { type FetchedPlanGuide, useFetchPlanGuide, useLogin, useLoginState, usePlanGuideState, useStartPlan } from '@/hooks/usePlanCreation'
import { useReloginToastOptions } from '@/hooks/useRelogin'
import { useKstToday } from '@/hooks/useSession'
import { PATHS } from '@/router/screens'
import { ApiError } from '@/services/api/errors'
import { loginErrorText, type LoginProvider } from '@/services/auth/login'
import { loadPlanDraft, savePlanDraft } from '@/services/device/planDraft'
import './PlanNew.css'

const START_FAILED = '판을 시작하지 못했어요. 다시 눌러 주세요'
const LOGIN_FAILED = '로그인이 되지 않았어요. 고른 내용은 그대로 있어요. 다시 눌러 주세요'
/** 끊긴 채 판 시작을 눌러 연결을 기다릴 때 (회색 안내, 빨강 아님) */
const START_WAITING_ONLINE = '인터넷이 연결되면 바로 저장돼요'

/** /auth/callback에서 돌아올 때 받는 값 */
export interface PlanCountResumeState {
  resume?: 'startPlan'
  over14Confirmed?: boolean
  loginFailed?: boolean
}

export default function PlanCountPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const resumeState = (location.state ?? null) as PlanCountResumeState | null
  const { toast, showDone } = useFeedback()
  const today = useKstToday()
  const { loggedIn, refresh } = useLoginState()
  const gs = usePlanGuideState(loggedIn)
  const login = useLogin()
  const startPlan = useStartPlan()
  const fetchGuide = useFetchPlanGuide()
  const reloginOptions = useReloginToastOptions()

  const [draft] = useState(loadPlanDraft)
  const days = useMemo(() => {
    const kept = keepPickableDays(draft?.mealDates ?? [], today)
    return kept.length
      ? kept
      : defaultMealDates(today, FIRST_PLAN_DEFAULTS.defaultDayCount, FIRST_PLAN_DEFAULTS.defaultFirstDayOffset)
  }, [draft, today])
  const range = gs.ranges.containerCount
  const guide = guideOf(gs.guide, gs.failed, days.length, range, GUIDE_RULE_LOAD_FAILED)
  const [userCount, setUserCount] = useState<number | null>(draft?.containerCount ?? null)
  const count = userCount ?? guide.suggested

  const [signupOpen, setSignupOpen] = useState(!!resumeState?.loginFailed)
  const [sheetError, setSheetError] = useState<string | null>(resumeState?.loginFailed ? LOGIN_FAILED : null)
  const [stepperError, setStepperError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const guideInProgress = !gs.checking && !startPlan.isSuccess && (gs.guide?.inProgressPlanId ?? null) !== null
  const inProgress = loggedIn && (conflict || guideInProgress)

  const onCount = (n: number) => {
    setUserCount(n)
    setStepperError(null)
    savePlanDraft({ mealDates: days, containerCount: n })
  }

  /** 로그인 바로 뒤에는 화면이 아직 P03을 못 받았으므로 받아 둔 값(fresh)으로 안내 통 수 · 규칙 번호를 맞춤 */
  const doStart = (over14Confirmed: boolean | null, fresh?: FetchedPlanGuide) => {
    const r = fresh?.guide?.ranges.containerCount ?? range
    const g = fresh ? guideOf(fresh.guide, fresh.failed, days.length, r, GUIDE_RULE_LOAD_FAILED) : guide
    if (fresh?.guide?.inProgressPlanId != null) {
      setSignupOpen(false)
      setConflict(true)
      return
    }
    if (count < r.min || count > r.max) {
      setSignupOpen(false)
      setStepperError(rangeErrorText(r))
      return
    }
    setSheetError(null)
    startPlan.mutate(
      {
        mealDates: days,
        confirmedContainerCount: count,
        suggestedContainerCount: g.suggested,
        guideRuleNo: g.ruleNo,
        over14Confirmed,
      },
      {
        onSuccess: () => {
          setSignupOpen(false)
          showDone('판을 시작했어요', () => navigate(PATHS.containers, { state: { navDir: 'forward' } }))
        },
        onError: (e) => {
          const err = e instanceof ApiError ? e : null
          if (err?.code === 'PLAN_IN_PROGRESS_EXISTS') {
            setSignupOpen(false)
            setConflict(true)
            return
          }
          if (err?.code === 'CONSENT_REQUIRED') {
            // 동의 값이 빠짐 → 가입 안내 창을 다시 보여 줌 (둘러본 값 그대로)
            setSheetError(err.message)
            setSignupOpen(true)
            return
          }
          if (err && (err.code === 'OUT_OF_RANGE' || err.code === 'VALIDATION_ERROR')) {
            setSignupOpen(false)
            setStepperError(err.message || rangeErrorText(range))
            return
          }
          if (signupOpen) setSheetError(START_FAILED)
          else if (err?.status === 401) toast(err.message, reloginOptions)
          else toast(START_FAILED)
        },
      },
    )
  }

  // Cognito 로그인에서 돌아옴 → 판 시작을 이어서 (한 번만)
  const resumed = useRef(false)
  useEffect(() => {
    if (resumed.current || resumeState?.resume !== 'startPlan' || !loggedIn) return
    resumed.current = true
    navigate(location.pathname, { replace: true, state: null })
    const over14 = resumeState.over14Confirmed ?? null
    void fetchGuide().then((fresh) => doStart(over14, fresh))
  })

  // 들어올 때 P03을 새로 받는 중에 누른 판 시작: 받는 중인 값을 기다렸다가 그 값으로 이어서 함 (GAP-13)
  // 새 값이 진행 중 판이 있다고 하면 doStart가 안내만 보여 줌 (누른 단추는 "판 시작"이었으므로 오늘로 옮기지 않음)
  const [startQueued, setStartQueued] = useState(false)
  const waitingOnline = startPlan.isPaused
  const onStart = () => {
    if (waitingOnline) return
    if (gs.checking) {
      if (startQueued) return
      setStartQueued(true)
      void fetchGuide({ latest: true }).then((fresh) => {
        setStartQueued(false)
        doStart(null, fresh)
      })
      return
    }
    if (inProgress) {
      navigate(PATHS.today, { state: { navDir: 'forward' } })
      return
    }
    if (!loggedIn) {
      setSheetError(null)
      setSignupOpen(true)
      return
    }
    doStart(null)
  }

  const onLogin = (provider: LoginProvider) => {
    // 가입 안내에서 본 통 수를 그대로 이어 감 (로그인 뒤 서버 안내가 와도 화면 수가 바뀌지 않게)
    if (userCount === null) onCount(count)
    login(provider, { kind: 'startPlan', over14Confirmed: true })
      .then((r) => {
        if (r !== 'done') return
        refresh()
        return fetchGuide().then((fresh) => doStart(true, fresh))
      })
      .catch((e) => setSheetError(loginErrorText(e, LOGIN_FAILED)))
  }

  return (
    <>
      <AppHeader back={PATHS.planDays} step="2 / 2" />
      <main id="main" className="page stack-xxl">
        <section>
          <h1 className="t-h1">몇 통 만들까요?</h1>
        </section>
        {inProgress ? (
          <div className="card-info t-body1">진행 중인 판이 있어요</div>
        ) : (
          <>
            <div className={`card-guide${guide.good ? ' is-good' : ''}`}>
              <Icon name={guide.good ? 'target' : 'info'} size={20} />
              <p className="card-guide__body t-body1">{guide.text}</p>
            </div>
            <section className="card-hero count-card" aria-label="만들 통 수">
              <Stepper
                label="만들 통 수"
                min={range.min}
                max={range.max}
                value={count}
                onChange={onCount}
                unit="통"
                rangeText={rangeHelpText(range)}
                errorText={rangeErrorText(range)}
                error={stepperError}
              />
              <BoxIcons count={count} />
            </section>
          </>
        )}
      </main>
      <BottomCta>
        <>
          {waitingOnline && !signupOpen && (
            <p className="t-body2 t-sub cta-note" role="status">
              <Icon name="cloud" size={20} />
              <span>{START_WAITING_ONLINE}</span>
            </p>
          )}
          <button
            type="button"
            className={`btn btn-primary${(startPlan.isPending && !waitingOnline && !signupOpen) || startQueued ? ' is-busy' : ''}`}
            aria-busy={startQueued || undefined}
            aria-disabled={waitingOnline || undefined}
            onClick={onStart}
          >
            {inProgress ? '오늘로 가기' : '판 시작'}
          </button>
        </>
      </BottomCta>
      <SignupSheet
        open={signupOpen}
        mode="signup"
        summary={`고른 먹을 날 ${days.length}일 · ${count}통은 그대로 이어져요.`}
        errorText={sheetError}
        busy={startPlan.isPending}
        onDismiss={() => setSignupOpen(false)}
        onLogin={onLogin}
      />
    </>
  )
}
