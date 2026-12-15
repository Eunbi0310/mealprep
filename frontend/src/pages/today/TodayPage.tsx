/**
 * 10 오늘 (하루 10초 끼니 체크, UFR-PREP-170 ~ 230, uiux 4-10)
 * - 상태 A 판 진행 중 · B 통 기록 전 · C 판 없음 · D 끊김(같은 짜임 + 오래 못 보냄 칩) · E 마지막 통 → G 판 끝 · F 불러오는 중
 * - 먹음: 누르기 1번. 기기에 먼저 남기고 화면은 바로 바뀜, 되돌리기 5초 (UFR-PREP-180 · 210 · 220)
 * - 못 먹음: 11 아래 창, 누르기 2번 안 (UFR-PREP-190)
 * - 이어 간 날 수 알약은 v1.1이라 놓지 않음 (D-21)
 * - 먹음 사진(선택, D-26): 먹음 뒤 "방금 먹은 통" 줄에서 사진 남기기 · 빼기. 먹음을 되돌리면 그 통 사진도 빠짐
 * - 챌린지 판(v1.1 C-6): "먹음"은 28 먹음 사진 아래 창으로 (사진 필수, 연결됐을 때만 남김). 못 먹음은 그대로
 * - 우리 반 카드(P31): 참여 중이면 27로, 아니면 만들기 · 초대 번호 넣기
 * - 서버가 409 ALL_CONTAINERS_CHECKED로 체크를 거절하면 알림 띠 대신 12 아래 창을 바로 띄움 (상태 E)
 */
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon, IconMark } from '@/components/common/Icon'
import { MenuThumb } from '@/components/common/MenuThumb'
import { NextBox } from '@/components/common/NextBox'
import { cheerStageOf, Scene } from '@/components/common/Scene'
import { SummaryCard } from '@/components/common/SummaryCard'
import { ContainerCountSheet, type CountSheetMode } from '@/components/plan/ContainerCountSheet'
import { ClassCard } from '@/components/challenge/ClassCard'
import { ClassPhotoMissing } from '@/components/challenge/ClassPhotoMissing'
import { EatenPhotoSheet, type EatenPhotoTarget } from '@/components/challenge/EatenPhotoSheet'
import { MissSheet } from '@/components/plan/MissSheet'
import { JustEatenRow } from '@/components/photo/JustEatenRow'
import { justEatenOf } from '@/domain/photo/justEaten'
import { canCheck, nextContainerOf, speakStats, statsOf, type ReviewReady } from '@/domain/plan/planView'
import { checkedMessage, menuNameOf, type MissStatus } from '@/domain/plan/status'
import type { ContainerMenu, ContainerStatus, TodayResponse } from '@/domain/plan/types'
import { useContainerActions } from '@/hooks/useContainerActions'
import { useStaleOutboxCount } from '@/hooks/useOutbox'
import { usePlanGuide } from '@/hooks/usePlanGuide'
import { usePlanPhotos } from '@/hooks/usePhotos'
import { reviewEntryText, useStartReview } from '@/hooks/useStartReview'
import { useTodayView } from '@/hooks/useToday'
import { PATHS } from '@/router/screens'
import { isCatchUpDismissed, dismissCatchUp } from '@/services/device/catchUpDismiss'
import { PHOTO_ON_REVIEW_NOTE } from '@/domain/review/review'
import { useSessionSub } from '@/hooks/useSession'
import { onOutboxRejected } from '@/services/outbox/rejections'
import { formatDate, kstDateTime } from '@/utils/kstDate'
import { MOTION_MS, replayClass, useAppear, useLargeText, vibrateTap } from '@/utils/motion'
import './TodayPage.css'

/** 빠르게 두 번 누름 막기 (프로토타입 800ms) */
const DOUBLE_TAP_MS = 800

export default function TodayPage() {
  const view = useTodayView()
  const { today, phase, stats, review } = view
  const navigate = useNavigate()
  const { toast, announce, showDone } = useFeedback()
  const { changeStatus, adjustCount } = useContainerActions()
  const guide = usePlanGuide()
  const startReview = useStartReview()
  const stale = useStaleOutboxCount()
  const largeText = useLargeText()
  const appearing = useAppear() ? '' : undefined
  const [screenOpenedAt] = useState(kstDateTime)
  const [missOpen, setMissOpen] = useState(false)
  // 창을 연 때의 통 (닫히는 0.25초 동안 제목이 다음 통으로 바뀌지 않게)
  const [missBox, setMissBox] = useState<{ containerId: number; menu?: ContainerMenu | null } | null>(null)
  const [countMode, setCountMode] = useState<CountSheetMode | null>(null)
  const [eatenTarget, setEatenTarget] = useState<EatenPhotoTarget | null>(null)
  const [eatenOpen, setEatenOpen] = useState(false)
  const lastEatAt = useRef(0)
  const eatBtn = useRef<HTMLButtonElement>(null)
  const cardRef = useRef<HTMLElement>(null)

  const sub = useSessionSub()
  // 돌아옴 카드 (UFR-PREP-240): 지난 통이 있고 오늘 "나중에"를 누르지 않았을 때만
  const [laterDone, setLaterDone] = useState(false)
  const returnCount = today?.returnContainers.length ?? 0
  const showCatchUp = phase === 'active' && returnCount > 0 && !laterDone && !isCatchUpDismissed(sub, view.todayIso)

  const plan = today?.plan ?? null
  const photoRequired = today?.challengePhotoRequired === true
  const { photos, addPhoto, dropPhoto } = usePlanPhotos(plan?.planId ?? null)
  const justEaten = plan && (phase === 'active' || phase === 'review') ? justEatenOf(plan.containers, view.todayIso) : null

  // 판의 통이 모두 정해져 서버가 체크를 거절함 → 12 "통을 더 만들었나요" (uiux 4-10 상태 E)
  useEffect(
    () =>
      onOutboxRejected((item, error) => {
        if (item.kind !== 'statusChange' || error.code !== 'ALL_CONTAINERS_CHECKED') return false
        setCountMode('ask')
        return true
      }),
    [],
  )
  // 몰아 체크가 챌린지 판 사진 규칙으로 거절됨 → 탓하지 않는 말로 (같은 말을 15 · 결과 고치기도 씀)
  useEffect(
    () =>
      onOutboxRejected((item, error) => {
        if (item.kind !== 'bulkStatusChange' || error.code !== 'PHOTO_REQUIRED') return false
        toast(`${PHOTO_ON_REVIEW_NOTE}. 못 먹음 · 상해서 버림만 여기서 정할 수 있어요`)
        return true
      }),
    [toast],
  )
  const todayBox = phase === 'active' ? (today?.todayContainer ?? null) : null
  const todayId = todayBox?.containerId ?? null

  // 오늘의 통이 바뀌면 카드 글자만 살짝 바뀜 (is-swap)
  const prevId = useRef(todayId)
  useEffect(() => {
    if (prevId.current !== null && todayId !== null && prevId.current !== todayId) replayClass(cardRef.current, 'is-swap', MOTION_MS.appearHold)
    prevId.current = todayId
  }, [todayId])

  const undo = (planId: number, containerId: number, prev: ContainerStatus, was: ContainerStatus) => {
    if (was === 'EATEN') void dropPhoto(containerId, `${containerId}번째 통`, { undo: false })
    void changeStatus({ planId, containerId, newStatus: prev, method: 'CORRECTION', place: 'today', undo: true }).then(() => announce('되돌렸어요'))
  }

  /** 체크 뒤: 알림 띠 + 되돌리기 5초 + 화면 읽기. 마지막 통이면 0.8초 "n통 모두 정했어요" 뒤 상태 G */
  const afterCheck = (current: TodayResponse, containerId: number, status: ContainerStatus) => {
    if (!current.plan) return
    const planId = current.plan.planId
    const containers = current.plan.containers.map((c) => (c.containerId === containerId ? { ...c, status } : c))
    const next = statsOf(containers)
    const last = next.undecided === 0
    announce(`${speakStats(next)}${last ? '. 판 돌아보기 단추가 있어요' : ''}`)
    toast(checkedMessage(containerId, status), { actionText: '되돌리기', onAction: () => undo(planId, containerId, 'UNDECIDED', status) })
    if (last) showDone(`${next.made}통 모두 정했어요`)
  }

  const onEat = () => {
    const now = Date.now()
    if (now - lastEatAt.current < DOUBLE_TAP_MS) return
    lastEatAt.current = now
    if (!today?.plan || !todayBox) {
      setCountMode('ask')
      return
    }
    if (photoRequired) {
      // 챌린지 판: 사진과 함께 한 번에 남김 (보낼 목록을 거치지 않음)
      setEatenTarget({ planId: today.plan.planId, containerId: todayBox.containerId, menu: todayBox.menu })
      setEatenOpen(true)
      return
    }
    vibrateTap()
    replayClass(eatBtn.current, 'is-tok', MOTION_MS.tok)
    void changeStatus({ planId: today.plan.planId, containerId: todayBox.containerId, newStatus: 'EATEN', method: 'AT_THE_TIME', screenOpenedAt, place: 'today' })
    afterCheck(today, todayBox.containerId, 'EATEN')
  }

  const onMiss = () => {
    if (!todayBox) {
      setCountMode('ask')
      return
    }
    setMissBox(todayBox)
    setMissOpen(true)
  }

  const onPickMiss = (status: MissStatus) => {
    setMissOpen(false)
    if (!today?.plan || !missBox || !canCheck(today, missBox.containerId)) return
    void changeStatus({ planId: today.plan.planId, containerId: missBox.containerId, newStatus: status, method: 'AT_THE_TIME', screenOpenedAt, place: 'today' })
    afterCheck(today, missBox.containerId, status)
  }

  const onEatenDone = (target: EatenPhotoTarget) => {
    setEatenOpen(false)
    vibrateTap()
    if (today) afterCheck(today, target.containerId, 'EATEN')
  }

  // 판이 이미 다 정해졌으면 12 "통을 더 만들었나요"로 (보낼 목록 거절과 같은 길)
  const onEatenRejected = (code: string | null) => {
    if (code !== 'ALL_CONTAINERS_CHECKED') return false
    setEatenOpen(false)
    setCountMode('ask')
    return true
  }

  const onSubmitCount = (count: number) => {
    setCountMode(null)
    if (!plan) return
    void adjustCount(plan.planId, count)
    toast(`만든 통을 ${count}통으로 고쳤어요`)
    announce(speakStats(statsOf(plan.containers)))
  }

  const cells = plan?.containers.map((c) => ({ key: c.containerId, status: c.status })) ?? []
  const summaryHeading = plan?.mealDates.length
    ? `이번 판 · ${formatDate(plan.mealDates[0], { weekday: false })} ~ ${formatDate(plan.mealDates[plan.mealDates.length - 1], { weekday: false })}`
    : '이번 판'

  const summary = stats && stats.made > 0 && <SummaryCard key="summary" stats={stats} cells={cells} heading={summaryHeading} ring={64} ended={phase === 'review'} />

  // 챌린지 판의 사진은 서버(반 화면)에 있어 기기 안 선택 사진 줄은 놓지 않음
  const photoRow = justEaten && !photoRequired && (
    <JustEatenRow
      key="photo"
      container={justEaten}
      photo={photos.get(justEaten.containerId)}
      onAdd={() => addPhoto(justEaten.containerId, `${justEaten.containerId}번째 통`)}
      onRemove={() => dropPhoto(justEaten.containerId, `${justEaten.containerId}번째 통`)}
    />
  )

  const todayGroup = todayBox && (
    <div className="today-group stack-s" key="today-group">
      <section ref={cardRef} className="card card-hero is-gray today-card" aria-labelledby="todayHead">
        <div className="today-card__top">
          <MenuThumb menu={todayBox.menu} size={88} />
          <div className="today-card__text">
            <p className="today-card__head" id="todayHead">
              오늘의 통 · {todayBox.containerId}번째 통
            </p>
            <p className="t-h2 today-card__menu">{menuNameOf(todayBox.menu)}</p>
          </div>
        </div>
        <div className="btn-pair">
          <button
            ref={eatBtn}
            type="button"
            className="btn btn-eat"
            onClick={onEat}
          >
            <Icon name="check" />
            <span className="sr-only">{`${todayBox.containerId}번째 통, ${menuNameOf(todayBox.menu)}, 먹음으로 남기기`}</span>
            <span aria-hidden="true">먹음</span>
          </button>
          <button type="button" className="btn btn-miss" aria-label={`${todayBox.containerId}번째 통, 못 먹음`} onClick={onMiss}>
            <Icon name="x" />
            못 먹음
          </button>
        </div>
      </section>
      {photoRow}
      <NextBox next={plan ? nextContainerOf(plan.containers) : null} />
      <Scene name={`cheer-${cheerStageOf(stats?.eaten ?? 0, stats?.made ?? 0, stats?.undecided ?? 0)}`} className="cheer-scene" />
    </div>
  )

  const storageRow = (
    <div className="row-list" key="storage">
      <Link className="row-btn" to={PATHS.storageGuide} state={{ navDir: 'forward' }}>
        <IconMark name="refrigerator" size={20} />
        <span className="row-btn__label">보관 안내 다시 보기</span>
        <Icon name="chevronRight" />
      </Link>
    </div>
  )

  return (
    <>
      <AppHeader title="오늘" big showDate pendingStale={stale} />
      <main id="main" className="page stack-xxl">
        {view.isLoading && <TodaySkeleton />}
        {view.isError && <TodayLoadError onRetry={view.refetch} />}

        {phase === 'active' && (
          <div className="stack-xxl" data-appear={appearing} key="A">
            {showCatchUp && (
              <CatchUpCard
                count={returnCount}
                onStart={() => navigate(PATHS.catchUp, { state: { navDir: 'forward' } })}
                onLater={() => {
                  dismissCatchUp(sub, view.todayIso)
                  setLaterDone(true)
                }}
              />
            )}
            {largeText ? [todayGroup, summary, storageRow] : [summary, todayGroup, storageRow]}
          </div>
        )}

        {phase === 'review' && review && (
          <div className="stack-xxl" data-appear={appearing} key="G">
            {summary}
            <ReviewDoneCard review={review} endedDate={today?.planEndSummary?.endedDate ?? null} onStart={() => startReview(review)} onMore={() => setCountMode('ask')} />
            {photoRow}
            {storageRow}
          </div>
        )}

        {phase === 'before-record' && (
          <div className="stack" key="B">
            <Link className="card-entry" to={PATHS.containers} state={{ navDir: 'forward' }}>
              <span className="card-entry__body">
                <span className="t-h3">
                  <IconMark name="pencil" size={20} />
                  요리 다 했나요?
                </span>
                <span className="t-body2">만든 통 수를 적어 주세요</span>
              </span>
              <Icon name="chevronRight" />
            </Link>
          </div>
        )}

        {phase === 'none' && today && <RestView today={today} onNewPlan={() => navigate(PATHS.planDays, { state: { navDir: 'forward' } })} />}

        {today && <ClassPhotoMissing today={today} />}
        {today && <ClassCard />}
      </main>

      <EatenPhotoSheet
        open={eatenOpen}
        target={eatenTarget}
        method="AT_THE_TIME"
        screenOpenedAt={screenOpenedAt}
        onDone={onEatenDone}
        onRejected={onEatenRejected}
        onClose={() => setEatenOpen(false)}
      />
      <MissSheet open={missOpen} containerId={missBox?.containerId ?? null} menu={missBox?.menu} onPick={onPickMiss} onClose={() => setMissOpen(false)} />
      <ContainerCountSheet
        open={countMode !== null}
        mode={countMode ?? 'ask'}
        current={stats?.made ?? 0}
        checked={stats?.checked ?? 0}
        range={guide.data?.ranges.containerCount ?? null}
        onSubmit={onSubmitCount}
        onClose={() => setCountMode(null)}
      />
    </>
  )
}

/** 돌아옴 카드 (v1.1, UFR-PREP-240): 오늘의 통 위. 저절로 열리는 창이 아니라 카드 */
function CatchUpCard({ count, onStart, onLater }: { count: number; onStart: () => void; onLater: () => void }) {
  return (
    <section className="card-guide stack-s catch-up-card" aria-labelledby="catchUpTitle">
      <div className="stack-s">
        <p className="t-h3" id="catchUpTitle">
          돌아왔네요. 지난 통 {count}개를 한 번에 정할까요?
        </p>
        <div className="btn-pair">
          <button type="button" className="btn btn-primary" onClick={onStart}>
            정하기
          </button>
          <button type="button" className="btn btn-text is-sub" onClick={onLater}>
            나중에
          </button>
        </div>
      </div>
    </section>
  )
}

/** 상태 G: 판 끝 입구 카드 (진한 라임 + 그림자 1단계 + 깃발, 오늘의 통 카드 자리) */
function ReviewDoneCard({
  review,
  endedDate,
  onStart,
  onMore,
}: {
  review: ReviewReady
  endedDate: string | null
  onStart: () => void
  onMore: () => void
}) {
  const { title, desc } = reviewEntryText(review)
  const endDay = endedDate ?? review.lastMealDate
  const blanks = review.kind === 'period-over' ? review.stats.undecided : 0
  return (
    <div className="stack-s">
      <section className="card-finish review-entry" aria-labelledby="doneTitle">
        {review.periodOver && endDay && <p className="done-kicker">{formatDate(endDay)}에 판을 마쳤어요</p>}
        <p className="done-title">
          <IconMark name="flag" size={20} />
          <span id="doneTitle">{title}</span>
        </p>
        <p className="t-body1">
          {blanks > 0 ? `${desc}. 체크 안 된 통 ${blanks}개는 돌아보기에서 정해요.` : desc}
        </p>
        <button type="button" className="btn btn-primary" onClick={onStart}>
          판 돌아보기
        </button>
        {review.inPeriod && (
          <button type="button" className="btn btn-text is-sub btn-block" onClick={onMore}>
            통을 더 만들었어요
          </button>
        )}
      </section>
    </div>
  )
}

/** 상태 C: 진행 중인 판 없음 (다음 판 전) */
function RestView({ today, onNewPlan }: { today: TodayResponse; onNewPlan: () => void }) {
  const appearing = useAppear() ? '' : undefined
  const dayBefore = today.appNotices.some((n) => n.kind === 'NEXT_PLAN_DAY_BEFORE')
  return (
    <div className="stack-xxl" data-appear={appearing}>
      {dayBefore && <div className="card-info t-body1">내일 새 판을 시작해 볼까요?</div>}
      <div className="empty-state rest">
        <Scene name="rest" />
        {today.nextPlanDate && (
          <p className="t-h2 with-icon">
            <IconMark name="calendarClock" size={20} />
            <span>다음 판은 {formatDate(today.nextPlanDate)}</span>
          </p>
        )}
        <p className="t-body1 t-sub">쉬어도 기록은 그대로 남아요.</p>
        <button type="button" className="btn btn-primary" onClick={onNewPlan}>
          <IconMark name="calendarPlus" size={20} />새 판 시작
        </button>
      </div>
    </div>
  )
}

/** 상태 F: 요약 카드와 오늘의 통 카드 자리 뼈대 (NFR-P7) */
function TodaySkeleton() {
  return (
    <div className="stack-xxl" aria-busy="true">
      <div className="skeleton today-skeleton--summary" aria-hidden="true">
        <span className="skeleton-ring" />
      </div>
      <div className="skeleton today-skeleton--card" aria-hidden="true">
        <span className="skeleton-thumb" />
      </div>
      <p className="sr-only" role="status">
        오늘 기록을 불러오는 중이에요
      </p>
    </div>
  )
}

/** 서버 값도 기기 사본도 없음 (첫 실행 + 끊김) */
function TodayLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="empty-state" role="alert">
      <Scene name="offline" />
      <p className="t-h3">오늘 기록을 불러오지 못했어요</p>
      <p className="t-body1 t-sub">연결을 확인한 뒤 다시 불러와 주세요.</p>
      <button type="button" className="btn btn-secondary" onClick={onRetry}>
        다시 불러오기
      </button>
    </div>
  )
}
