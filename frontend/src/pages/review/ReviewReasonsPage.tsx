/**
 * 16 까닭과 양 (판 끝 돌아보기 2단계, UFR-PREP-310 · 340, uiux 4-16)
 * - 못 먹은 통: 통마다 까닭 칩 하나 (글 쓰는 칸 0개). 2통 이상이면 "모두 같은 까닭이에요"로 칩 줄 하나
 * - 상해서 버린 통: "까닭: 상함이 보임 (따로 묻지 않아요)"
 * - 못 먹음 통에서 "상함이 보임"을 고르면 줄 제목이 "상해서 버림"으로 바뀜 (FR-07-3)
 * - 모두 먹은 판: "양은 어땠나요?" 딱 맞음 · 모자랐음
 * - "다음" · "넘어가기" 모두 보낼 목록(P19)에 넣고 17로. 넘어가기는 SKIPPED (지난 기준 그대로, UFR-PREP-340 시나리오 3)
 * - 이미 답한 판(P17 existingAnswers)이면 다시 보내지 않음 (한 판에 한 번, 409 ALREADY_ANSWERED 막기)
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { BottomCta } from '@/components/common/BottomCta'
import { Icon, IconMark } from '@/components/common/Icon'
import { MenuThumb } from '@/components/common/MenuThumb'
import { ChoiceChips } from '@/components/review/ChoiceChips'
import { ReviewNotice, ReviewSkeleton } from '@/components/review/ReviewNotice'
import { STATUS_LABEL } from '@/domain/plan/status'
import {
  PORTIONS,
  REASONS,
  reflectionBody,
  reviewStepText,
  shownStatusOf,
  type PortionAnswer,
  type Reason,
  type ReflectionDraft,
} from '@/domain/review/review'
import { usePlanReview, useReviewActions } from '@/hooks/useReview'
import { useReviewPlan } from '@/hooks/useReviewPlan'
import { PATHS } from '@/router/screens'
import { ApiError } from '@/services/api/errors'
import { loadReviewDraft, saveReviewDraft } from '@/services/device/reviewDraft'
import { Scene } from '@/components/common/Scene'
import './review.css'

function draftOf(planId: number | null): ReflectionDraft {
  const d = loadReviewDraft(planId)
  return { reasons: new Map(d.reasons ?? []), same: !!d.same, sameReason: d.sameReason ?? null, portion: d.portion ?? null }
}

export default function ReviewReasonsPage() {
  const { view, plan, planId, lists } = useReviewPlan()
  const review = usePlanReview(planId)
  const navigate = useNavigate()
  const { recordReflection } = useReviewActions()
  const titleId = useId()
  const sameId = useId()
  const [draft, setDraft] = useState<ReflectionDraft>(() => draftOf(planId))
  const [loadedFor, setLoadedFor] = useState(planId)
  if (loadedFor !== planId) {
    setLoadedFor(planId)
    setDraft(draftOf(planId))
  }

  // 이미 남긴 답(P17)은 미리 채움 (기기에 남은 답이 없을 때만)
  const existing = review.data?.existingAnswers ?? null
  const [prefilled, setPrefilled] = useState(false)
  if (existing && !prefilled) {
    setPrefilled(true)
    if (!draft.reasons.size && !draft.portion) {
      const reasons = new Map<number, Reason>()
      for (const a of existing.containerAnswers) if (a.answer !== 'SKIPPED') reasons.set(a.containerId, a.answer)
      const portion = existing.portionAnswer && existing.portionAnswer !== 'SKIPPED' ? existing.portionAnswer : null
      setDraft((d) => ({ ...d, reasons, portion }))
    }
  }

  useEffect(() => {
    if (planId === null) return
    saveReviewDraft(planId, { reasons: [...draft.reasons], same: draft.same, sameReason: draft.sameReason, portion: draft.portion })
  }, [draft, planId])

  // 물을 것이 없는 판(빈칸만 남김)도 빈 답 {}을 한 번 보냄: 나만의 기준은 P19에서만 정해짐. 통 기록 없는 판은 보내지 않음
  const nothingToAsk =
    !!plan && !!lists && plan.containers.length > 0 && lists.missed.length + lists.spoiled.length === 0 && !lists.allEaten
  const [emptySentFor, setEmptySentFor] = useState<number | null>(null)
  const emptySending = useRef<number | null>(null)
  const reviewSettled = review.isSuccess || review.isError
  useEffect(() => {
    if (!nothingToAsk || !lists || planId === null || existing || !reviewSettled || emptySending.current === planId) return
    emptySending.current = planId
    // 보낼 목록(기기)에 넣은 뒤 넘어감. 서버로 보내기는 보낼 목록이 이어서 함
    void recordReflection(planId, reflectionBody(lists, draft)).finally(() => setEmptySentFor(planId))
  }, [nothingToAsk, planId, existing, reviewSettled, recordReflection, lists, draft])

  const steps = loadReviewDraft(planId).steps ?? 2
  const inProgressMessage = review.error instanceof ApiError && review.error.code === 'PLAN_IN_PROGRESS' ? review.error.message : null
  const missed = useMemo(() => lists?.missed ?? [], [lists])
  const hasMissed = !!lists && missed.length + lists.spoiled.length > 0

  const setReason = (containerId: number, reason: Reason) =>
    setDraft((d) => ({ ...d, reasons: new Map(d.reasons).set(containerId, reason) }))
  const setSameReason = (reason: Reason) =>
    setDraft((d) => ({ ...d, sameReason: reason, reasons: new Map(missed.map((c) => [c.containerId, reason])) }))
  const setPortion = (portion: PortionAnswer) => setDraft((d) => ({ ...d, portion }))

  const finish = (skip: boolean) => {
    if (planId !== null && lists && !existing) {
      const body = reflectionBody(lists, draft, skip)
      void recordReflection(planId, body)
    }
    saveReviewDraft(planId, { flow: true })
    navigate(PATHS.reviewResult, { state: { navDir: 'forward', flow: true } })
  }

  const header = <AppHeader title="판 돌아보기" step={reviewStepText(16, steps)} back={PATHS.today} />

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
  // 물을 것이 없는 판 (통 기록 없음 · 빈칸만 남김) → 17. 빈칸만 남긴 판은 위에서 빈 답을 보낸 뒤 넘어감
  if (!hasMissed && !lists.allEaten) {
    if (nothingToAsk && !existing && emptySentFor !== planId) {
      return (
        <>
          {header}
          <main id="main" className="page">
            <ReviewSkeleton text="판 결과로 넘어가는 중이에요" />
          </main>
        </>
      )
    }
    saveReviewDraft(planId, { flow: true })
    return <Navigate to={PATHS.reviewResult} replace state={{ navDir: 'forward', flow: true }} />
  }

  const sameOn = draft.same && missed.length >= 2

  return (
    <>
      {header}
      <main id="main" className="page stack-xxl">
        <Scene name="reasons" />
        <section aria-labelledby={titleId}>
          <h2 className="t-h1" id={titleId}>
            {hasMissed ? '못 먹은 통은 왜 남았나요?' : '양은 어땠나요?'}
          </h2>
          <div className="card-guide" style={{ marginTop: 'var(--spacing-l)' }}>
            <IconMark name="info" size={20} />
            <p className="card-guide__body t-body2">다음 판을 맞추는 데만 써요. 넘어가도 돼요.</p>
          </div>
        </section>

        {hasMissed ? (
          <div>
            {missed.length >= 2 && (
              <label className="check-row">
                <input type="checkbox" checked={draft.same} onChange={(e) => setDraft((d) => ({ ...d, same: e.target.checked }))} />
                <span className="check-mark">
                  <Icon name="check" />
                </span>
                <span>모두 같은 까닭이에요</span>
              </label>
            )}
            {sameOn && (
              <div className="same-group">
                <p className="t-body2 t-sub same-group__label" id={sameId}>
                  못 먹은 통 {missed.length}개의 까닭
                </p>
                <ChoiceChips options={REASONS} value={draft.sameReason} onChange={setSameReason} labelledBy={sameId} />
              </div>
            )}
            <ul className="review-cards" style={{ marginTop: 'var(--spacing-l)' }} aria-label="못 먹은 통의 까닭">
              {missed.map((c) => {
                const id = `r-${c.containerId}`
                const reason = draft.reasons.get(c.containerId)
                return (
                  <li key={c.containerId} className="card-list review-card">
                    <div className="review-card__head" style={{ marginBottom: sameOn ? 0 : undefined }}>
                      <MenuThumb menu={c.menu} size={40} />
                      <p className="review-card__name" id={id}>
                        {c.containerId}번째 통 · {STATUS_LABEL[shownStatusOf(c.status, reason)]}
                      </p>
                    </div>
                    {!sameOn && (
                      <ChoiceChips options={REASONS} value={reason} onChange={(r) => setReason(c.containerId, r)} labelledBy={id} />
                    )}
                  </li>
                )
              })}
              {lists.spoiled.map((c) => (
                <li key={c.containerId} className="card-list review-card">
                  <div className="review-card__head">
                    <MenuThumb menu={c.menu} size={40} />
                    <p className="review-card__name">{c.containerId}번째 통 · 상해서 버림</p>
                  </div>
                  <p className="fixed-reason">까닭: 상함이 보임 (따로 묻지 않아요)</p>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ChoiceChips className="amount-group" options={PORTIONS} value={draft.portion} onChange={setPortion} labelledBy={titleId} />
        )}
      </main>
      <BottomCta>
        <button type="button" className="btn btn-primary" onClick={() => finish(false)}>
          다음
        </button>
        <button type="button" className="btn btn-text is-sub" onClick={() => finish(true)}>
          넘어가기
        </button>
      </BottomCta>
    </>
  )
}
