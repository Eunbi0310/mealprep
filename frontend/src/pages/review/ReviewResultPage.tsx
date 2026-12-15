/**
 * 17 판 결과 (판 끝 돌아보기 3단계, UFR-PREP-290 · 320 · 340 · 400, uiux 4-17) + 18 · 19 아래 창
 * - 흐름(15 → 16 → 17): 돌아보기 답(P18 · P19)을 다 보낸 뒤 P20을 부름. 끊겨 있으면 기기 값으로 숫자만 보이고 기다림
 * - 보기만(20에서 옴, ?planId=): 제목 "판 결과", 바꾸기 없음, 아래 단추 "확인" → 뒤로
 * - 먹은 통을 가장 크게 (64px, 0부터 올라감 한 번), 완료율은 원 그래프 88px. 통 기록 없음 판은 안내 한 줄, 완료율 없음
 * - "다음 판 정하기" · "바꾸기" → 18. 18 "새 판 짜기" → 02 (P22 안 부름, D-23) / "그날 시작할게요" → P22 → (물어야 하면 19) → 10
 * - 18 · 다음 판 줄의 숫자는 오늘부터 셈 (제품 검증 1차 M2). 서버로 보낼 때만 판 끝난 날 기준으로 바꿈:
 *   보낼 days = 화면 n + 지난 날 수(오늘 − 판 끝난 날). 서버 규칙(1 ~ 60, minDays 이상, D-44 · D-45)은 그대로
 * - 판 끝 며칠 뒤 연 사람(D-45): 화면 최소 = P20 nextSchedule.minDays − 지난 날 수(0 = 오늘). 기본 일수(오늘 + 7)가
 *   화면 범위 밖이면 닫을 때 P22를 부르지 않고 10. P22가 400 OUT_OF_RANGE context.minDays를 주면 그 값으로 최소를 올림
 */
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { BottomCta } from '@/components/common/BottomCta'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon, IconMark } from '@/components/common/Icon'
import { MenuStack } from '@/components/common/MenuThumb'
import { SummaryCard } from '@/components/common/SummaryCard'
import { ResultCorrectSheet } from '@/components/review/ResultCorrectSheet'
import { NextPlanSheet } from '@/components/review/NextPlanSheet'
import { NotificationConsentSheet } from '@/components/review/NotificationConsentSheet'
import { ReviewNotice, ReviewSkeleton } from '@/components/review/ReviewNotice'
import { speakStats, statsOf } from '@/domain/plan/planView'
import type { PrepSchema } from '@/types/api'
import {
  cellsFromNumbers,
  cheerTextOf,
  daysSinceEnd,
  type DecidedStatus,
  minDaysFromError,
  NEXT_SCHEDULE_DAYS,
  nextDaysRuleOf,
  resultStatsOf,
  PHOTO_ON_REVIEW_NOTE,
  reviewStepText,
  sameCounts,
  screenDaysText,
  standardTextOf,
  tooMuchCountOf,
  toServerDays,
} from '@/domain/review/review'
import { useCorrectPlanResult, usePlanResult, usePlanReview, useSetNextSchedule } from '@/hooks/useReview'
import { useKstToday } from '@/hooks/useSession'
import { useReviewPlan } from '@/hooks/useReviewPlan'
import { PATHS } from '@/router/screens'
import { trackPlanResultOnce } from '@/services/analytics/track'
import { ApiError } from '@/services/api/errors'
import { clearReviewDraft, loadReviewDraft, saveReviewDraft } from '@/services/device/reviewDraft'
import { addDays, diffDays, formatDate } from '@/utils/kstDate'
import { Scene } from '@/components/common/Scene'
import './review.css'

type NextScheduleResponse = PrepSchema<'NextScheduleResponse'>

/** 챌린지 완주 표시 (P20 challengeCompleted, UFR-PREP-380): 챌린지 판이 아니면 null → 안 보임. 탓하는 말 없이 */
function challengeNoticeOf(completed: boolean | null | undefined, noRecord: boolean) {
  if (completed === true) return { good: true, title: '챌린지 완주', body: '이번 판을 끝까지 체크했어요. 수고했어요!' }
  if (completed !== false) return null
  return noRecord
    ? { good: false, title: '이번 챌린지는 완주로 세지 못했어요', body: '다음 판은 만든 통 수부터 적어 봐요' }
    : { good: false, title: '이번 챌린지는 완주로 세지 못했어요', body: '체크하지 못한 칸이 남았어요. 다음 챌린지에서 다시 해 봐요' }
}

/** 다음 판 정하기가 끊김으로 안 될 때 (서버 문구가 없을 때만) */
const SCHEDULE_OFFLINE_TEXT = '연결을 확인한 뒤 다시 눌러 주세요'
/** 다음 판을 이미 시작해 결과를 고칠 수 없을 때 (409, 탓하지 않는 말) */
const CORRECT_LOCKED_TEXT = '다음 판을 이미 시작해서 이 판 결과는 더 고칠 수 없어요. 기록은 그대로 남아 있어요'

export default function ReviewResultPage() {
  const [params] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { toast, announce } = useFeedback()
  const { view, plan: reviewPlan, planId: reviewPlanId, endedDate } = useReviewPlan()
  const todayIso = useKstToday()

  const viewParam = params.get('planId')
  const viewPlanId = viewParam && /^\d+$/.test(viewParam) ? Number(viewParam) : null
  // 흐름에서 다음 판 날짜(P22)를 정하면 오늘 값(P01)이 "판 없음"으로 바뀌어 돌아볼 판 번호가 사라짐
  // → 19 알림 동의 · 10으로 넘어가기 전까지 처음 받은 판 번호를 붙잡아 둠 (Phase 3 실제 서버 연동에서 드러남)
  const [heldPlanId, setHeldPlanId] = useState<number | null>(reviewPlanId)
  if (reviewPlanId !== null && heldPlanId !== reviewPlanId) setHeldPlanId(reviewPlanId)
  const flowPlanId = reviewPlanId ?? heldPlanId
  const flow = viewPlanId === null && flowPlanId !== null
  const planId = viewPlanId ?? flowPlanId
  const result = usePlanResult(planId, { waitForPending: flow })
  // 기준 까닭 줄의 "양이 많아 남은 통 n개"는 P17 이미 남긴 답에서 셈 (P20에는 까닭별 통 수가 없음, m-6)
  const answers = usePlanReview(planId, !!result.data?.personalStandard?.changedReasons.includes('TOO_MUCH'))
  const setNext = useSetNextSchedule()

  const today = view.today
  const copyPlan = today?.plan && today.plan.planId === planId ? today.plan : (reviewPlan ?? null)
  const draft = loadReviewDraft(flowPlanId)
  const [countUp] = useState(() => flow && !draft.counted && !(location.state as { noCount?: boolean } | null)?.noCount)
  useEffect(() => {
    if (flow && flowPlanId !== null) saveReviewDraft(flowPlanId, { counted: true, flow: true })
  }, [flow, flowPlanId])

  const [sheet, setSheet] = useState<'flow' | 'change' | null>(null)
  const [correctOpen, setCorrectOpen] = useState(false)
  const [correctError, setCorrectError] = useState<string | null>(null)
  const correct = useCorrectPlanResult()
  const [consentFor, setConsentFor] = useState<string | null>(null)
  const [scheduled, setScheduled] = useState<NextScheduleResponse | null>(null)
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  /** P22 거절(400 OUT_OF_RANGE context.minDays)로 알게 된 더 큰 최소 (날이 바뀌어 P20 값보다 커진 때) */
  const [refusedMinDays, setRefusedMinDays] = useState<number | null>(null)

  const data = result.data
  const stats = data ? resultStatsOf(data.numbers) : flow && copyPlan ? statsOf(copyPlan.containers) : null
  // 응원 종류는 서버 값(D-40). 끊겨 기기 숫자만 있을 때는 같은 규칙으로 기기에서 고름
  const cheer = data
    ? cheerTextOf(data.cheerMessageType, stats?.eaten ?? 0)
    : stats
      ? cheerTextOf(stats.made > 0 && stats.eaten === stats.made ? 'ALL_EATEN' : stats.eaten > 0 ? 'EATEN_FIRST' : 'NEXT_TRY', stats.eaten)
      : null
  const cells =
    copyPlan && (!data || sameCounts(copyPlan.containers, data.numbers))
      ? copyPlan.containers.map((c) => ({ key: c.containerId, status: c.status }))
      : data
        ? cellsFromNumbers(data.numbers)
        : []
  const noRecord = data ? data.noContainerRecord : !!copyPlan && copyPlan.containers.length === 0
  const challengeNotice = challengeNoticeOf(data?.challengeCompleted, noRecord)
  // 메뉴 그림 줄은 서버 값(P20 menus, D-41)이 기준. 서버 값이 없을 때(끊겨 기기 숫자만 있을 때)만 기기 판 사본에서 씀
  const menus = data?.menus ?? copyPlan?.containers.map((c) => c.menu) ?? []

  // 결과를 처음 받았을 때 판마다 한 번 화면 읽기
  const announced = useRef<number | null>(null)
  useEffect(() => {
    if (!data || !stats || noRecord || announced.current === data.planId) return
    announced.current = data.planId
    announce(`이번 판 결과, ${speakStats({ ...stats, undecided: 0 })}`)
  })

  // 이벤트: 서버가 확정한 숫자가 보일 때만 (기기 숫자 · 다시 받는 중인 옛 값은 빼고)
  const settled = data && !result.isFetching && !result.waitingForPending ? data : null
  useEffect(() => {
    if (!settled) return
    const { made, eaten, rate } = resultStatsOf(settled.numbers)
    trackPlanResultOnce(settled.planId, {
      made_count: made,
      eaten_count: eaten,
      ...(settled.noContainerRecord || rate === null ? {} : { completion_rate: rate }),
      opened_from: flow ? 'flow' : 'history',
    })
  }, [settled, flow])

  const defaultDays = data?.nextSchedule.defaultDays ?? null
  const decidedDays = scheduled?.currentDays ?? data?.nextSchedule.firstDays ?? null
  const serverMinDays = data ? Math.max(data.nextSchedule.minDays, refusedMinDays ?? data.nextSchedule.minDays) : null
  const scheduledDate = scheduled?.scheduledDate ?? data?.nextSchedule.scheduledDate ?? null
  // 흐름의 판이 끝난 날. 알면 화면 숫자를 오늘부터 셈(지난 날 수를 뺌), 모르면 지난 날 0으로 보고 날짜 줄을 숨김
  const baseDate = copyPlan && copyPlan.planId === flowPlanId ? endedDate : null
  const elapsed = daysSinceEnd(baseDate, todayIso)
  const rule = defaultDays !== null ? nextDaysRuleOf(defaultDays, serverMinDays, decidedDays, elapsed) : null
  // 다음 판 줄: 흐름은 오늘부터 센 화면 일수(정했으면 예정일까지 남은 날). 정할 수 없는 판(고를 날 없음)은 줄을 숨김
  // 보기만(20에서 옴)은 기록 그대로 (처음 정한 일수 · 예정일)
  const shownDays = flow
    ? scheduledDate && baseDate
      ? Math.max(0, diffDays(todayIso, scheduledDate))
      : rule?.canRest
        ? rule.initial
        : null
    : decidedDays
  const nextDate = scheduledDate ?? (flow && baseDate && shownDays !== null ? addDays(todayIso, shownDays) : null)
  const shownDaysText = shownDays === null ? null : flow ? screenDaysText(shownDays) : `${shownDays}일 뒤`
  const alreadyDecided = scheduledDate !== null

  const goToday = (date: string | null) => {
    clearReviewDraft(flowPlanId)
    if (date) toast(`다음 판은 ${formatDate(date)}이에요`)
    navigate(PATHS.today, { replace: true, state: { navDir: 'forward' } })
  }

  /** 서버 일수로 정함 (화면 일수는 onDecideScreen이 바꿔 넘김) */
  const decide = (days: number) => {
    if (planId === null) return
    setScheduleError(null)
    setNext.mutate(
      { planId, days },
      {
        onSuccess: (res) => {
          setScheduled(res)
          setSheet(null)
          if (res.askNotificationConsent) setConsentFor(res.scheduledDate)
          else goToday(res.scheduledDate)
        },
        onError: (e) => {
          const raised = minDaysFromError(e)
          if (raised !== null) setRefusedMinDays((m) => Math.max(m ?? raised, raised))
          setScheduleError(e instanceof ApiError && e.status !== 0 ? e.message : SCHEDULE_OFFLINE_TEXT)
        },
      },
    )
  }

  const onDismissSheet = () => {
    // 흐름에서 정하지 않고 닫으면 "그날 시작할게요"와 같게 기본 일수로 정함 (uiux 4-18)
    // 단 기본 일수로는 예정일이 지난 날이 되면(minDays > 기본, D-45) P22를 부르지 않고 정하지 않은 채 10으로
    if (sheet === 'flow') {
      if (alreadyDecided) goToday(scheduledDate)
      else if (rule && rule.dismissDays !== null) decide(rule.dismissDays)
      else if (rule) goToday(null)
      return
    }
    setSheet(null)
    setScheduleError(null)
  }

  /** 18 "그날 시작할게요": 화면 일수(오늘부터) → 서버 일수(판 끝난 날부터) */
  const onDecideScreen = (screenDays: number) => decide(toServerDays(screenDays, elapsed))

  /** 판 결과 고치기 (P21): 응답을 기다림. 다음 판을 이미 시작했으면(409) 탓하지 않는 말로 */
  const onCorrect = (containerId: number, newStatus: DecidedStatus) => {
    if (planId === null) return
    setCorrectError(null)
    correct.mutate(
      { planId, body: { containerId, newStatus } },
      {
        onSuccess: () => {
          setCorrectOpen(false)
          toast('판 결과를 고쳤어요')
          announce('판 결과를 고쳤어요. 완료율이 새로 계산됐어요')
        },
        onError: (e) => {
          if (e instanceof ApiError && e.code === 'PHOTO_REQUIRED') setCorrectError(`${PHOTO_ON_REVIEW_NOTE}. 사진이 없는 통은 먹음으로 고칠 수 없어요`)
          else if (e instanceof ApiError && e.status === 409) setCorrectError(CORRECT_LOCKED_TEXT)
          else setCorrectError(e instanceof ApiError && e.status !== 0 ? e.message : SCHEDULE_OFFLINE_TEXT)
        },
      },
    )
  }

  const onNewPlan = () => {
    clearReviewDraft(flowPlanId)
    setSheet(null)
    navigate(PATHS.planDays, {
      state: { navDir: 'forward', from: 'review', endedPlanId: planId, defaultDays, minDays: serverMinDays, elapsedDays: elapsed },
    })
  }

  // 이 판의 통 목록을 아는 때만 (오늘 값의 판 사본). 다른 지난 판을 보기만 할 때는 통 목록이 없어 숨김
  const canCorrect = !noRecord && !!data && !result.waitingForPending && !!copyPlan && copyPlan.planId === planId && copyPlan.containers.length > 0
  const steps = draft.steps ?? 2
  const header = flow ? (
    <AppHeader title="판 돌아보기" step={copyPlan && copyPlan.containers.length > 0 ? reviewStepText(17, steps) : undefined} back={PATHS.today} />
  ) : (
    <AppHeader title="판 결과" back="history" historyFallback={PATHS.history} />
  )

  const inProgressMessage =
    result.error instanceof ApiError && (result.error.code === 'PLAN_IN_PROGRESS' || result.error.code === 'PLAN_NOT_FOUND')
      ? result.error.message
      : null

  if (planId === null || inProgressMessage) {
    return (
      <>
        {header}
        <main id="main" className="page">
          {view.isLoading ? <ReviewSkeleton text="판 결과를 불러오는 중이에요" /> : <ReviewNotice message={inProgressMessage ?? '아직 마친 판이 없어요.'} />}
        </main>
      </>
    )
  }

  if (!stats) {
    return (
      <>
        {header}
        <main id="main" className="page">
          {result.isError ? (
            <div className="empty-state" role="alert">
              <Scene name="error" />
              <p className="t-h3">판 결과를 불러오지 못했어요</p>
              <button type="button" className="btn btn-secondary" onClick={() => void result.refetch()}>
                다시 불러오기
              </button>
            </div>
          ) : (
            <ReviewSkeleton text="판 결과를 불러오는 중이에요" />
          )}
        </main>
      </>
    )
  }

  const standard = data?.personalStandard
    ? standardTextOf(data.personalStandard, flow ? (draft.standardChange ?? null) : null, {
        madeCount: data.numbers.madeCount,
        tooMuchCount: tooMuchCountOf(answers.data?.existingAnswers),
      })
    : null

  return (
    <>
      {header}
      <main id="main" className="page stack-xxl">
        <div className="stack-xxl" data-appear="">
          <Scene name={stats.made > 0 && stats.eaten === stats.made ? 'result-done' : 'result-miss'} />
          <section aria-labelledby="result-title" className="stack">
            <h2 className="t-h1" id="result-title">
              이번 판 결과
            </h2>
            {challengeNotice && (
              <div className={`card-guide cheer-card${challengeNotice.good ? ' is-good' : ''}`} data-testid="challenge-notice">
                <IconMark name={challengeNotice.good ? 'check' : 'target'} badge={32} tone={challengeNotice.good ? 'done' : 'soft'} />
                <div className="card-guide__body">
                  <p className="t-h2">{challengeNotice.title}</p>
                  <p className="t-body2">{challengeNotice.body}</p>
                </div>
              </div>
            )}
            {noRecord ? (
              <p className="card-info t-body1">만든 통 수를 적지 않은 판이에요. 다음 판에는 다 담은 뒤 적어 볼까요?</p>
            ) : (
              <>
                <SummaryCard stats={stats} cells={cells} mode="result" size="xl" ring={88} countUp={countUp}>
                  {menus.some((m) => m?.name) && (
                    <div className="menu-row">
                      <MenuStack menus={menus} />
                      <span className="menu-row__label">이번 판 메뉴</span>
                    </div>
                  )}
                </SummaryCard>
                {cheer && (
                  <div className="card-guide is-good cheer-card">
                    <IconMark name="check" badge={32} tone="done" />
                    <p className="cheer card-guide__body">{cheer}</p>
                  </div>
                )}
              </>
            )}
          </section>

          {result.waitingForPending && (
            <div className="card-info review-wait" role="status">
              <Icon name="cloud" />
              <p className="t-body2">아직 보내지 못한 답이 있어요. 연결되면 나만의 기준을 정해요.</p>
            </div>
          )}

          {standard && (
            <section className="card-lime" aria-labelledby="std-head">
              <p className="std-head">
                <IconMark name="target" size={20} />
                <span id="std-head">{standard.head}</span>
              </p>
              <p className="t-h2 std-num">{standard.num}</p>
              <p className="t-body2">{standard.why}</p>
            </section>
          )}

          {canCorrect && (
            <button type="button" className="btn btn-text" onClick={() => { setCorrectError(null); setCorrectOpen(true) }}>
              판 결과 고치기
              <Icon name="chevronRight" />
            </button>
          )}

          {shownDays !== null && (
            <div className="row-between next-row">
              <p className="t-body1 with-icon">
                <IconMark name="calendarClock" size={20} />
                <span id="nextText">
                  다음 판은 {shownDaysText}
                  {nextDate && ` · ${formatDate(nextDate)}`}
                </span>
              </p>
              {flow && (
                <button type="button" className="btn btn-text" aria-describedby="nextText" onClick={() => setSheet('change')}>
                  바꾸기
                  <Icon name="chevronRight" />
                </button>
              )}
            </div>
          )}
        </div>
      </main>

      <BottomCta>
        {flow ? (
          <button type="button" className="btn btn-primary" disabled={!data} onClick={() => setSheet('flow')}>
            다음 판 정하기
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => navigate(-1)}>
            확인
          </button>
        )}
      </BottomCta>

      {flow && (
        <NextPlanSheet
          open={sheet !== null}
          initialDays={rule?.initial ?? NEXT_SCHEDULE_DAYS.min}
          minDays={rule?.min ?? NEXT_SCHEDULE_DAYS.min}
          maxDays={rule?.max ?? NEXT_SCHEDULE_DAYS.max}
          canRest={rule?.canRest ?? true}
          today={baseDate ? todayIso : null}
          busy={setNext.isPending}
          error={scheduleError}
          onNewPlan={onNewPlan}
          onDecide={onDecideScreen}
          onDismiss={onDismissSheet}
        />
      )}
      {canCorrect && copyPlan && (
        <ResultCorrectSheet
          open={correctOpen}
          containers={copyPlan.containers}
          photoRequired={view.today?.challengePhotoRequired === true}
          busy={correct.isPending}
          error={correctError}
          onSubmit={onCorrect}
          onClose={() => setCorrectOpen(false)}
        />
      )}
      <NotificationConsentSheet open={consentFor !== null} scheduledDate={consentFor} onDone={() => goToday(consentFor)} />
    </>
  )
}
