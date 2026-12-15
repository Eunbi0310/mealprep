/**
 * 30 밀린 체크 한 번에 하기 (UFR-PREP-240, uiux 4-10 [v1.1] 돌아옴 · 4-15 짜임을 같이 씀)
 * - 10 오늘의 "정하기"로 들어옴. 지난 통마다 먹음 · 못 먹음 · 상해서 버림 세 칸, "모두 먹음" 한 번이면 모두 먹음
 * - "정했어요": 고른 것을 보낼 목록(P12)에 한 번에 넣고 10으로. 고른 것이 없으면 누를 수 없음 (빈칸은 그대로 둠)
 * - "나중에": 닫고 그날은 10에 카드를 다시 띄우지 않음. 빈칸은 그대로
 * - 챌린지 판: 사진 없는 통은 먹음으로 못 남김 → "먹음" 칸과 "모두 먹음"을 숨김 + 안내
 */
import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { BottomCta } from '@/components/common/BottomCta'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { MenuThumb } from '@/components/common/MenuThumb'
import { Scene } from '@/components/common/Scene'
import { ChoiceChips } from '@/components/review/ChoiceChips'
import { ReviewSkeleton } from '@/components/review/ReviewNotice'
import { menuNameOf, STATUS_LABEL } from '@/domain/plan/status'
import { BLANK_CHOICES, PHOTO_ON_REVIEW_NOTE, type DecidedStatus } from '@/domain/review/review'
import { useContainerActions } from '@/hooks/useContainerActions'
import { useSessionSub } from '@/hooks/useSession'
import { useTodayView } from '@/hooks/useToday'
import { PATHS } from '@/router/screens'
import { dismissCatchUp } from '@/services/device/catchUpDismiss'
import '@/pages/review/review.css'

const CHOICES = BLANK_CHOICES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))
const CHALLENGE_CHOICES = CHOICES.filter((c) => c.value !== 'EATEN')

export default function CatchUpPage() {
  const view = useTodayView()
  const sub = useSessionSub()
  const navigate = useNavigate()
  const { toast, announce } = useFeedback()
  const { bulkChange } = useContainerActions()
  const [picks, setPicks] = useState<Map<number, DecidedStatus>>(() => new Map())
  const [sending, setSending] = useState(false)

  const today = view.today
  const planId = today?.plan?.planId ?? null
  const list = today?.returnContainers ?? []
  const photoRequired = today?.challengePhotoRequired === true
  const header = <AppHeader title="돌아왔네요" back={PATHS.today} />

  if (view.isLoading) {
    return (
      <>
        {header}
        <main id="main" className="page">
          <ReviewSkeleton text="지난 통을 불러오는 중이에요" />
        </main>
      </>
    )
  }
  // 보낼 통이 없으면(다 정함 · 직접 열음) 오늘로
  if (!today || planId === null || list.length === 0) return <Navigate to={PATHS.today} replace state={{ navDir: 'back' }} />

  const backToday = () => navigate(PATHS.today, { replace: true, state: { navDir: 'back' } })
  const pick = (containerId: number, status: DecidedStatus) => setPicks((m) => new Map(m).set(containerId, status))
  const allEaten = () => {
    setPicks(new Map(list.map((c) => [c.containerId, 'EATEN' as const])))
    announce(`지난 통 ${list.length}개를 모두 먹음으로 골랐어요`)
  }
  const later = () => {
    dismissCatchUp(sub, view.todayIso)
    backToday()
  }
  const submit = async () => {
    if (sending || planId === null) return
    const chosen = [...picks]
      .filter(([, s]) => !(photoRequired && s === 'EATEN'))
      .map(([containerId, newStatus]) => ({ containerId, newStatus }))
    if (!chosen.length) return
    setSending(true)
    await bulkChange(planId, chosen)
    announce(`지난 통 ${chosen.length}개를 정했어요`)
    toast(`지난 통 ${chosen.length}개를 정했어요`)
    backToday()
  }

  const chosenCount = [...picks].filter(([, s]) => !(photoRequired && s === 'EATEN')).length

  return (
    <>
      {header}
      <main id="main" className="page stack-xxl">
        <Scene name="blanks" />
        <div>
          <section aria-labelledby="catch-title">
            <h2 className="t-h1" id="catch-title">
              돌아왔네요
            </h2>
            <p className="t-body1 review-lead">
              지난 통 {list.length}개가 아직 정해지지 않았어요.
              <br />
              기억나는 대로 한 번에 정해 주세요.
            </p>
          </section>

          {photoRequired ? (
            <p className="card-info t-body1 review-all" role="note">
              {PHOTO_ON_REVIEW_NOTE}. 여기서는 못 먹음과 상해서 버림만 고를 수 있어요.
            </p>
          ) : (
            <button type="button" className="btn btn-secondary review-all" onClick={allEaten}>
              <span className="with-icon">
                <Icon name="check" size={16} />
                모두 먹음
              </span>
            </button>
          )}

          <ul className="review-cards" aria-label="지난 통">
            {list.map((c) => {
              const labelId = `catch-${c.containerId}`
              return (
                <li key={c.containerId} className="card-list review-card">
                  <div className="review-card__head">
                    <MenuThumb menu={c.menu} size={40} />
                    <p className="review-card__name" id={labelId}>
                      {c.containerId}번째 통 · {menuNameOf(c.menu)}
                    </p>
                  </div>
                  <ChoiceChips
                    className={photoRequired ? 'is-three is-two' : 'is-three'}
                    options={photoRequired ? CHALLENGE_CHOICES : CHOICES}
                    value={photoRequired && picks.get(c.containerId) === 'EATEN' ? undefined : picks.get(c.containerId)}
                    onChange={(s) => pick(c.containerId, s)}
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
        <button type="button" className="btn btn-primary" disabled={chosenCount === 0 || sending} onClick={() => void submit()}>
          {chosenCount > 0 ? `${chosenCount}개 정했어요` : '정했어요'}
        </button>
        <button type="button" className="btn btn-text is-sub" onClick={later}>
          나중에
        </button>
      </BottomCta>
    </>
  )
}
