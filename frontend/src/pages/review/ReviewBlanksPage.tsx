/**
 * 15 빈칸 메우기 (판 끝 돌아보기 1단계, UFR-PREP-290 · 300, uiux 4-15)
 * - 빈칸(안 정함) 통마다 먹음 · 못 먹음 · 상해서 버림 세 칸. "모두 먹음" 한 번이면 모두 먹음으로 골라짐 (하나씩 바꿀 수 있음)
 * - "다음": 고른 것을 보낼 목록(P18)에 넣고 16으로. 고른 것이 없으면 보내지 않음
 * - "지금은 넘어갈게요": 빈칸은 안 정함으로 남아 분모에만 듦. 탓하는 말 없음
 * - 빈칸이 없으면 이 화면을 건너뛰고 16이 "1 / 2"로 시작. "뒤로"는 10 상태 G (고른 답은 남음)
 * - P17로 서버가 판 끝을 인정하는지 봄 (409 PLAN_IN_PROGRESS면 안내만)
 * - 챌린지 판(v1.1 C-6): 사진 없는 통은 먹음으로 못 메움 → "먹음" 칸과 "모두 먹음"을 숨기고 못 먹음 · 상해서 버림만 (서버는 409 PHOTO_REQUIRED)
 */
import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { BottomCta } from '@/components/common/BottomCta'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon, IconMark } from '@/components/common/Icon'
import { MenuThumb } from '@/components/common/MenuThumb'
import { ChoiceChips } from '@/components/review/ChoiceChips'
import { ReviewNotice, ReviewSkeleton } from '@/components/review/ReviewNotice'
import { menuNameOf, STATUS_LABEL } from '@/domain/plan/status'
import { BLANK_CHOICES, blankFillBody, reviewStepText, type DecidedStatus } from '@/domain/review/review'
import { usePlanReview, useReviewActions } from '@/hooks/useReview'
import { useReviewPlan } from '@/hooks/useReviewPlan'
import { PATHS } from '@/router/screens'
import { ApiError } from '@/services/api/errors'
import { loadReviewDraft, saveReviewDraft } from '@/services/device/reviewDraft'
import { formatDate } from '@/utils/kstDate'
import { Scene } from '@/components/common/Scene'
import './review.css'

const CHOICES = BLANK_CHOICES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))
/** 챌린지 판: 사진이 없는 빈칸은 먹음을 고르지 못함 */
const CHALLENGE_CHOICES = CHOICES.filter((c) => c.value !== 'EATEN')
const CHALLENGE_BLANK_NOTE = '챌린지 판에서는 먹음에 사진이 필요해서 여기서는 못 먹음과 상해서 버림만 고를 수 있어요. 정하지 않아도 괜찮아요.'

export default function ReviewBlanksPage() {
  const { view, plan, planId, lists, endedDate } = useReviewPlan()
  const review = usePlanReview(planId)
  const navigate = useNavigate()
  const { announce } = useFeedback()
  const { fillBlanks } = useReviewActions()
  const [picks, setPicks] = useState<Map<number, DecidedStatus>>(() => new Map(loadReviewDraft(planId).blankPicks ?? []))

  // 판 번호를 늦게 알게 되면(기기 사본 → 서버 값) 그 판의 남은 답을 불러옴
  const [loadedFor, setLoadedFor] = useState(planId)
  if (loadedFor !== planId) {
    setLoadedFor(planId)
    setPicks(new Map(loadReviewDraft(planId).blankPicks ?? []))
  }

  useEffect(() => {
    if (planId !== null) saveReviewDraft(planId, { blankPicks: [...picks] })
  }, [picks, planId])

  const blanks = useMemo(() => lists?.blanks ?? [], [lists])
  const photoRequired = view.today?.challengePhotoRequired === true
  const inProgressMessage = review.error instanceof ApiError && review.error.code === 'PLAN_IN_PROGRESS' ? review.error.message : null

  const pick = (containerId: number, status: DecidedStatus) => setPicks((m) => new Map(m).set(containerId, status))

  const allEaten = () => {
    setPicks(new Map(blanks.map((b) => [b.containerId, 'EATEN' as const])))
    announce(`빈칸 ${blanks.length}개를 모두 먹음으로 골랐어요`)
  }

  const goReasons = () => {
    saveReviewDraft(planId, { steps: 3 })
    navigate(PATHS.reviewReasons, { state: { navDir: 'forward' } })
  }

  const onNext = () => {
    // 챌린지 판이면 이전에 남은 임시 답의 먹음은 보내지 않음
    const sendable = photoRequired ? new Map([...picks].filter(([, status]) => status !== 'EATEN')) : picks
    const body = blankFillBody(blanks, sendable)
    if (planId !== null && body) void fillBlanks(planId, body)
    goReasons()
  }

  const header = <AppHeader title="판 돌아보기" step={reviewStepText(15, 3)} back={PATHS.today} />

  if (view.isLoading) {
    return (
      <>
        {header}
        <main id="main" className="page">
          <ReviewSkeleton text="돌아볼 판을 불러오는 중이에요" />
        </main>
      </>
    )
  }
  if (!plan || !lists || inProgressMessage) {
    return (
      <>
        {header}
        <main id="main" className="page">
          <ReviewNotice message={inProgressMessage ?? undefined} />
        </main>
      </>
    )
  }
  // 통 기록 없음 판은 17로, 빈칸이 없으면 16이 "1 / 2"로 시작
  if (plan.containers.length === 0) return <Navigate to={PATHS.reviewResult} replace state={{ navDir: 'forward' }} />
  if (!blanks.length) {
    if (!loadReviewDraft(planId).steps) saveReviewDraft(planId, { steps: 2 })
    return <Navigate to={PATHS.reviewReasons} replace state={{ navDir: 'forward' }} />
  }

  const periodOver = !!view.review?.periodOver && !!endedDate

  return (
    <>
      {header}
      <main id="main" className="page stack-xxl">
        <Scene name="blanks" />
        <div>
          <section aria-labelledby="done-title">
            {periodOver && endedDate && <p className="ended-note">{formatDate(endedDate, { weekday: false })}에 판이 끝났어요</p>}
            <h2 className="t-h1 done-head" id="done-title">
              <IconMark name="flag" size={20} />
              <span>판을 마쳤어요</span>
            </h2>
            <p className="t-body1 review-lead">
              체크 안 된 통이 {blanks.length}개 있어요.
              <br />
              기억나는 대로 정해 주세요.
            </p>
          </section>

          {photoRequired ? (
            <p className="card-info t-body1 review-all" role="note">
              {CHALLENGE_BLANK_NOTE}
            </p>
          ) : (
            <button type="button" className="btn btn-secondary review-all" onClick={allEaten}>
              <span className="with-icon">
                <Icon name="check" size={16} />
                모두 먹음
              </span>
            </button>
          )}

          <ul className="review-cards" aria-label="체크 안 된 통">
            {blanks.map((b) => {
              const labelId = `blank-${b.containerId}`
              return (
                <li key={b.containerId} className="card-list review-card">
                  <div className="review-card__head">
                    <MenuThumb menu={b.menu} size={40} />
                    <p className="review-card__name" id={labelId}>
                      {b.containerId}번째 통 · {menuNameOf(b.menu)}
                    </p>
                  </div>
                  <ChoiceChips
                    className={photoRequired ? 'is-three is-two' : 'is-three'}
                    options={photoRequired ? CHALLENGE_CHOICES : CHOICES}
                    value={photoRequired && picks.get(b.containerId) === 'EATEN' ? undefined : picks.get(b.containerId)}
                    onChange={(s) => pick(b.containerId, s)}
                    labelledBy={labelId}
                    checkMark={false}
                  />
                </li>
              )
            })}
          </ul>
        </div>
      </main>
      <BottomCta>
        <button type="button" className="btn btn-primary" onClick={onNext}>
          다음
        </button>
        <button type="button" className="btn btn-text is-sub" onClick={goReasons}>
          지금은 넘어갈게요
        </button>
      </BottomCta>
    </>
  )
}
