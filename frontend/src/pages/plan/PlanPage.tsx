/**
 * 13 이번 판 (UFR-PREP-150 · 160 · 240, uiux 4-13)
 * - 판 사본(P01 plan, D-02) + 못 보낸 바뀜을 얹어 그림. 끊겨도 같은 값 (기기 먼저)
 * - 먹을 날 줄: 기록 있는 날을 누르면 그날 기록 아래 창, 기록 없는 지난 날은 흐림 + 누를 수 없음 (02와 같은 규칙)
 * - 통 줄을 누르면 상태 고치기 (고침 CORRECTION, 되돌리기 5초). 판이 끝나면 고치지 않고 안내
 * - 만든 통 수 고치기: 12와 같은 아래 창. 체크한 통 수보다 적게 못 줄임
 * - 먹음 사진(선택, D-26): 먹음 통 줄에 32px 사진, 통 아래 창에 사진 칸(크게 보기 · 바꾸기 · 빼기 + 되돌리기 5초)
 * - 챌린지 판(v1.1): 사진 없는 통을 "먹음"으로 고치면 28 먹음 사진 아래 창 (CORRECTION). 기기 안 사진 칸은 놓지 않음
 *   판이 끝난 뒤에도 먹음 통은 아래 창을 열어 기록 · 사진만 봄 (상태 목록 없음)
 */
import { useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { ClassPhotoMissing } from '@/components/challenge/ClassPhotoMissing'
import { ClassPhotoPart } from '@/components/challenge/ClassPhotoPart'
import { EatenPhotoSheet, type EatenPhotoTarget } from '@/components/challenge/EatenPhotoSheet'
import { DayRecordSheet } from '@/components/common/DayRecordSheet'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon, IconMark } from '@/components/common/Icon'
import type { IconName } from '@/components/common/icons'
import { MenuThumb } from '@/components/common/MenuThumb'
import { ProgressRing } from '@/components/common/ProgressRing'
import { ReviewEntry } from '@/components/common/ReviewEntry'
import { Sheet } from '@/components/common/Sheet'
import { StatusChip } from '@/components/common/StatusChip'
import { StorageChip } from '@/components/common/StorageChip'
import { ContainerCountSheet, PLAN_ENDED_COUNT_TEXT } from '@/components/plan/ContainerCountSheet'
import { PhotoImage } from '@/components/photo/PhotoImage'
import { PhotoPart } from '@/components/photo/PhotoPart'
import { photoAltText, photoCaption } from '@/domain/photo/photoText'
import { recordsOn, speakStats, statsOf } from '@/domain/plan/planView'
import { checkedMessage, menuNameOf, STATUS_ICON, STATUS_LABEL } from '@/domain/plan/status'
import type { ContainerStatus, PlanSnapshot, SnapshotContainer } from '@/domain/plan/types'
import { useContainerActions } from '@/hooks/useContainerActions'
import { usePendingContainerIds, useStaleOutboxCount } from '@/hooks/useOutbox'
import { usePlanGuide } from '@/hooks/usePlanGuide'
import { usePlanPhotos, type PhotoRecord } from '@/hooks/usePhotos'
import { reviewEntryText, useStartReview } from '@/hooks/useStartReview'
import { useTodayView } from '@/hooks/useToday'
import { PATHS } from '@/router/screens'
import { dayOfMonth, formatDate, formatShort, rangeText } from '@/utils/kstDate'
import { prefersReducedMotion, useAppear } from '@/utils/motion'
import { Scene } from '@/components/common/Scene'
import './PlanPage.css'

/** 판이 끝난 뒤 통 상태를 누름 (상태는 판 돌아보기 15 · 16에서 정함) */
const PLAN_ENDED_STATUS_TEXT = '판이 끝났어요. 판 돌아보기에서 정해 주세요'

const EDIT_STATES: ReadonlyArray<{ status: ContainerStatus; help: string }> = [
  { status: 'EATEN', help: '' },
  { status: 'NOT_EATEN', help: '약속이 생겼거나 손이 안 갔을 때' },
  { status: 'DISCARDED_SPOILED', help: '상태가 의심되어 버렸을 때' },
  { status: 'UNDECIDED', help: '아직 정하지 않은 통으로 돌려요' },
]

export default function PlanPage() {
  const view = useTodayView()
  const { today, phase, stats, review, todayIso } = view
  const navigate = useNavigate()
  const { toast, announce } = useFeedback()
  const { changeStatus, adjustCount } = useContainerActions()
  const guide = usePlanGuide()
  const startReview = useStartReview()
  const stale = useStaleOutboxCount()
  const appearing = useAppear() ? '' : undefined
  const plan = today?.plan ?? null
  const photoRequired = today?.challengePhotoRequired === true
  const pendingIds = usePendingContainerIds(plan?.planId)
  const { photos, addPhoto, dropPhoto } = usePlanPhotos(plan?.planId ?? null)
  const [editId, setEditId] = useState<number | null>(null)
  const [countOpen, setCountOpen] = useState(false)
  const [eatenTarget, setEatenTarget] = useState<EatenPhotoTarget | null>(null)
  const [eatenOpen, setEatenOpen] = useState(false)
  // 연결된 판의 먹음 통에서 "사진 바꾸기"로 여는 사진만 올리기 창 (먹음은 그대로)
  const [attachTarget, setAttachTarget] = useState<EatenPhotoTarget | null>(null)
  const [attachOpen, setAttachOpen] = useState(false)
  const [recordDay, setRecordDay] = useState<string | null>(null)
  const [targetDay, setTargetDay] = useState<string | null>(null)
  const editTitleId = useId()
  const listRef = useRef<HTMLDivElement>(null)

  /** 상태·통 수를 고칠 수 있음 = 서버 판이 진행 중 (다 정해도 판 기간 안이면 고칠 수 있음) */
  const editable = today?.status === 'IN_PROGRESS' && !review?.periodOver
  const showPlan = !!plan && (phase === 'active' || phase === 'before-record' || phase === 'review')
  const recorded = !!plan && plan.containers.length > 0
  const todayId = phase === 'active' ? (today?.todayContainer?.containerId ?? null) : null
  const editBox = editId !== null ? (plan?.containers.find((c) => c.containerId === editId) ?? null) : null

  const openEdit = (box: SnapshotContainer) => {
    if (!editable && box.status !== 'EATEN') {
      toast(PLAN_ENDED_STATUS_TEXT)
      return
    }
    setEditId(box.containerId)
  }

  const applyState = (status: ContainerStatus) => {
    const box = editBox
    setEditId(null)
    if (!plan || !box || box.status === status) return
    if (status === 'EATEN' && photoRequired) {
      // 챌린지 판: 먹음은 사진과 함께 (서버는 사진 없는 먹음을 409 PHOTO_REQUIRED로 막음)
      setEatenTarget({ planId: plan.planId, containerId: box.containerId, menu: box.menu })
      setEatenOpen(true)
      return
    }
    const prev = box.status
    const planId = plan.planId
    void changeStatus({ planId, containerId: box.containerId, newStatus: status, method: 'CORRECTION', place: 'plan' })
    const next = statsOf(plan.containers.map((c) => (c.containerId === box.containerId ? { ...c, status } : c)))
    toast(checkedMessage(box.containerId, status), {
      actionText: '되돌리기',
      onAction: () =>
        void changeStatus({ planId, containerId: box.containerId, newStatus: prev, method: 'CORRECTION', place: 'plan', undo: true }).then(() => announce('되돌렸어요')),
    })
    announce(speakStats(next))
  }

  const openCount = () => {
    if (!editable) {
      toast(PLAN_ENDED_COUNT_TEXT)
      return
    }
    setCountOpen(true)
  }

  const submitCount = (count: number) => {
    setCountOpen(false)
    if (!plan || count === plan.containers.length) return
    void adjustCount(plan.planId, count)
    toast(`만든 통을 ${count}통으로 고쳤어요`)
  }

  const jumpTo = (day: string) => {
    if (!plan) return
    const boxes = recordsOn(plan.containers, day)
    if (!boxes.length) {
      toast(`${formatDate(day)}에 체크한 통이 없어요`)
      return
    }
    setTargetDay(day)
    const first = listRef.current?.querySelector<HTMLElement>(`#box-${boxes[0].containerId}`)
    first?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' })
    first?.focus({ preventScroll: true })
  }

  const targetIds = new Set(plan && targetDay ? recordsOn(plan.containers, targetDay).map((c) => c.containerId) : [])
  const dayRecords =
    plan && recordDay
      ? recordsOn(plan.containers, recordDay).map((c) => ({ containerId: c.containerId, menuName: menuNameOf(c.menu), status: c.status }))
      : []

  return (
    <>
      <AppHeader title="이번 판" big pendingStale={stale} />
      <main id="main" className="page stack-xxl">
        {review && <ReviewEntry {...reviewEntryText(review)} onStart={() => startReview(review)} />}
        {view.isLoading && (
          <div className="stack-xxl" aria-busy="true">
            <div className="skeleton plan-skeleton--summary" aria-hidden="true">
              <span className="skeleton-ring" />
            </div>
            <div className="skeleton plan-skeleton--list" aria-hidden="true" />
            <p className="sr-only" role="status">
              이번 판을 불러오는 중이에요
            </p>
          </div>
        )}
        {view.isError && (
          <div className="empty-state" role="alert">
            <Scene name="error" />
            <p className="t-h3">이번 판을 불러오지 못했어요</p>
            <button type="button" className="btn btn-secondary" onClick={view.refetch}>
              다시 불러오기
            </button>
          </div>
        )}

        {showPlan && plan && stats && (
          <div className="stack-xxl" data-appear={appearing}>
            <Scene name="week" />
            <section className="card-dark card-summary on-dark" aria-labelledby="planSumTitle">
              <div className="plan-sum">
                {recorded && <ProgressRing eaten={stats.eaten} total={stats.made} size={64} tone="dark" silent />}
                <div className="plan-sum__text">
                  {recorded && (
                    <p className="t-h2" id="planSumTitle">
                      {stats.made}통 중 {stats.eaten}통 먹음
                      {stats.rate !== null && <span className="sr-only">, {stats.rate}퍼센트</span>}
                    </p>
                  )}
                  <p className="plan-range" id={recorded ? undefined : 'planSumTitle'}>
                    {rangeText(plan.mealDates)} · 먹을 날 {plan.mealDates.length}일
                  </p>
                </div>
              </div>
            </section>

            <ClassPhotoMissing today={today} />

            <DayRow plan={plan} todayIso={todayIso} onOpenRecord={setRecordDay} onJump={jumpTo} />

            <section aria-labelledby="list-title">
              <h2 id="list-title" className="section-title">
                통 목록
              </h2>
              {recorded ? (
                <div className="row-list card-list" ref={listRef}>
                  {plan.containers.map((box) => (
                    <BoxRow
                      key={box.containerId}
                      box={box}
                      isToday={box.containerId === todayId}
                      isTarget={targetIds.has(box.containerId)}
                      pending={pendingIds.has(box.containerId)}
                      editable={editable}
                      photo={box.status === 'EATEN' ? photos.get(box.containerId) : undefined}
                      onOpen={() => openEdit(box)}
                    />
                  ))}
                </div>
              ) : (
                <div className="before-record">
                  <p className="t-body1">만든 통 수를 적으면 통 목록이 생겨요</p>
                  <button type="button" className="btn btn-primary" onClick={() => navigate(PATHS.containers, { state: { navDir: 'forward' } })}>
                    만든 통 수 적기
                  </button>
                </div>
              )}
            </section>

            <div className="row-list">
              {recorded && (
                <button type="button" className="row-btn count-row" onClick={openCount}>
                  <IconMark name="pencil" size={20} />
                  <span className="row-btn__label">
                    만든 통 <strong>{plan.containers.length}통</strong>
                  </span>
                  <span className="row-btn__right">고치기</span>
                  <Icon name="chevronRight" />
                </button>
              )}
              <Link className="row-btn" to={PATHS.storageGuide} state={{ navDir: 'forward' }}>
                <IconMark name="refrigerator" size={20} />
                <span className="row-btn__label">보관 안내 다시 보기</span>
                <Icon name="chevronRight" />
              </Link>
            </div>
          </div>
        )}

        {phase === 'none' && today && (
          <div className="empty-state">
            <Scene name="rest" />
            {today.nextPlanDate && <p className="t-h2">다음 판은 {formatDate(today.nextPlanDate)}</p>}
            <p className="t-body1">쉬어도 기록은 그대로 남아요.</p>
            <button type="button" className="btn btn-primary" onClick={() => navigate(PATHS.planDays, { state: { navDir: 'forward' } })}>
              새 판 시작
            </button>
          </div>
        )}
      </main>

      <Sheet open={editBox !== null} onDismiss={() => setEditId(null)} labelledBy={editTitleId} id="sheet-edit">
        {editBox && (
          <>
            <h2 className="sheet__title sheet__title--thumb">
              <MenuThumb menu={editBox.menu} size={40} />
              <span id={editTitleId}>
                {editBox.containerId}
                {editBox.status === 'EATEN' ? '번째 통 기록' : '번째 통 상태 고치기'}
              </span>
            </h2>
            {editBox.status === 'EATEN' && !photoRequired && (
              <PhotoPart
                name={`${editBox.containerId}번째 통`}
                photo={photos.get(editBox.containerId)}
                alt={photoAltText(editBox.containerId, menuNameOf(editBox.menu), editBox.checkedDate ? formatDate(editBox.checkedDate, { weekday: false }) : null)}
                caption={photoCaption(editBox.containerId, menuNameOf(editBox.menu), editBox.checkedDate ? formatDate(editBox.checkedDate, { weekday: false }) : null)}
                onAdd={() => addPhoto(editBox.containerId, `${editBox.containerId}번째 통`)}
                onRemove={() => dropPhoto(editBox.containerId, `${editBox.containerId}번째 통`)}
              />
            )}
            {editBox.status === 'EATEN' && photoRequired && plan && (
              <ClassPhotoPart
                name={`${editBox.containerId}번째 통`}
                challengeId={today?.challengeId ?? null}
                challengePhotoId={editBox.challengePhotoId}
                devicePhoto={photos.get(editBox.containerId)}
                alt={photoAltText(editBox.containerId, menuNameOf(editBox.menu), editBox.checkedDate ? formatDate(editBox.checkedDate, { weekday: false }) : null)}
                caption={photoCaption(editBox.containerId, menuNameOf(editBox.menu), editBox.checkedDate ? formatDate(editBox.checkedDate, { weekday: false }) : null)}
                onChange={() => {
                  setAttachTarget({ planId: plan.planId, containerId: editBox.containerId, menu: editBox.menu })
                  setEditId(null)
                  setAttachOpen(true)
                }}
              />
            )}
            <p className="t-body2 t-sub">
              {!editable ? PLAN_ENDED_STATUS_TEXT : editBox.status === 'EATEN' ? '상태 고치기 · 하나를 누르면 바로 바뀌어요.' : '하나를 누르면 바로 바뀌어요.'}
            </p>
            <div className="row-list sheet-state" hidden={!editable}>
              {EDIT_STATES.map((s) => {
                const current = editBox.status === s.status
                return (
                  <button
                    key={s.status}
                    type="button"
                    className="row-btn"
                    aria-current={current ? 'true' : undefined}
                    onClick={() => applyState(s.status)}
                  >
                    <Icon name={STATUS_ICON[s.status] as IconName} />
                    <span className="row-btn__label">
                      <span className="t-h3">{STATUS_LABEL[s.status]}</span>
                      {s.help && <small>{s.help}</small>}
                    </span>
                    {current && <span className="row-btn__right">지금 상태</span>}
                  </button>
                )
              })}
            </div>
          </>
        )}
        <div className="sheet__actions">
          <button type="button" className="btn btn-text" data-sheet-close>
            닫기
          </button>
        </div>
      </Sheet>

      <EatenPhotoSheet
        open={eatenOpen}
        target={eatenTarget}
        method="CORRECTION"
        onDone={(t) => {
          setEatenOpen(false)
          toast(checkedMessage(t.containerId, 'EATEN'))
          announce(`${t.containerId}번째 통 먹음, 사진을 남겼어요`)
        }}
        onClose={() => setEatenOpen(false)}
      />
      <EatenPhotoSheet
        open={attachOpen}
        target={attachTarget}
        method="CORRECTION"
        mode="attach"
        sheetId="sheet-attach-photo-plan"
        onDone={(t) => {
          setAttachOpen(false)
          toast('반 사진을 바꿨어요')
          announce(`${t.containerId}번째 통 사진을 반에 올렸어요`)
        }}
        onClose={() => setAttachOpen(false)}
      />
      <ContainerCountSheet
        open={countOpen}
        mode="fix"
        current={plan?.containers.length ?? 0}
        checked={stats?.checked ?? 0}
        range={guide.data?.ranges.containerCount ?? null}
        note={'늘린 통은 "안 정함"으로 붙어요.'}
        onSubmit={submitCount}
        onClose={() => setCountOpen(false)}
      />
      <DayRecordSheet open={recordDay !== null} date={recordDay} records={dayRecords} onClose={() => setRecordDay(null)} onJump={jumpTo} />
    </>
  )
}

/** 먹을 날 줄: 날마다 한 칸 + 그날 체크한 통 표시 */
function DayRow({
  plan,
  todayIso,
  onOpenRecord,
  onJump,
}: {
  plan: PlanSnapshot
  todayIso: string
  onOpenRecord: (day: string) => void
  onJump: (day: string) => void
}) {
  return (
    <section aria-labelledby="days-title">
      <h2 id="days-title" className="sr-only">
        먹을 날
      </h2>
      <div className="day-row" role="list" aria-label="먹을 날 줄. 기록 있는 날을 누르면 그날 체크한 통을 보여 줘요">
        {plan.mealDates.map((day) => {
          const boxes = recordsOn(plan.containers, day)
          const isToday = day === todayIso
          const emptyPast = !boxes.length && day < todayIso
          const spoken =
            `${formatDate(day)}${isToday ? ', 오늘' : ''}, ` +
            (boxes.length
              ? `기록 있음, 체크한 통 ${boxes.length}개, ${boxes.map((b) => `${b.containerId}번째 통 ${STATUS_LABEL[b.status]}`).join(', ')}, 눌러서 기록 보기`
              : emptyPast
                ? '기록 없음'
                : '체크한 통 없음')
          const cls = ['cal-day', isToday && 'is-today', boxes.length ? 'has-record' : emptyPast && 'is-empty-past'].filter(Boolean).join(' ')
          return (
            <div className="day-col" role="listitem" key={day}>
              <button
                type="button"
                className={cls}
                disabled={emptyPast}
                aria-disabled={emptyPast || undefined}
                onClick={() => (boxes.length ? onOpenRecord(day) : onJump(day))}
              >
                <span className="sr-only">{spoken}</span>
                <span aria-hidden="true">{dayOfMonth(day)}</span>
              </button>
              <div className="day-marks" aria-hidden="true">
                {boxes.length ? boxes.map((b) => <Icon key={b.containerId} name={STATUS_ICON[b.status] as IconName} />) : <span className="dot">·</span>}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** 통 줄 하나: 번호 · 메뉴 그림 40px · 메뉴 / 상태 칩 · 체크한 날 · 보관 칩 · 보내는 중 */
function BoxRow({
  box,
  isToday,
  isTarget,
  pending,
  editable,
  photo,
  onOpen,
}: {
  box: SnapshotContainer
  isToday: boolean
  isTarget: boolean
  pending: boolean
  editable: boolean
  photo: PhotoRecord | undefined
  onOpen: () => void
}) {
  const menu = menuNameOf(box.menu)
  const mine = box.menu?.kind === 'MY_MENU'
  const spoken =
    `${box.containerId}번째 통, ${menu}${isToday ? ', 오늘의 통' : ''}, ${STATUS_LABEL[box.status]}` +
    (box.checkedDate ? `, ${formatDate(box.checkedDate, { weekday: false })} 체크` : '') +
    (mine ? ', 보관 방법 확인 안 됨' : '') +
    (pending ? ', 보내는 중' : '') +
    (photo ? ', 사진 있음' : '') +
    (editable ? ', 상태 고치기' : box.status === 'EATEN' ? ', 기록 보기' : '')
  const cls = ['row-btn', 'box-row', isToday && 'is-today', isTarget && 'is-target'].filter(Boolean).join(' ')
  return (
    <button type="button" className={cls} id={`box-${box.containerId}`} onClick={onOpen}>
      <span className="sr-only">{spoken}</span>
      <span className="box-no" aria-hidden="true">
        {box.containerId}
      </span>
      <MenuThumb menu={box.menu} size={40} />
      <span className="row-btn__label" aria-hidden="true">
        <span className="box-menu">{menu}</span>
        <span className="box-line">
          <StatusChip status={box.status} />
          {box.checkedDate && <span className="box-date">{formatShort(box.checkedDate)}</span>}
          {mine && <StorageChip />}
          {pending && (
            <span className="pending-chip">
              <Icon name="cloud" />
              보내는 중
            </span>
          )}
        </span>
      </span>
      {photo && <PhotoImage blob={photo.blob} alt="" className="box-photo" width={32} height={32} />}
      {isToday && (
        <span className="today-chip" aria-hidden="true">
          오늘
        </span>
      )}
      <Icon name="chevronRight" />
    </button>
  )
}
