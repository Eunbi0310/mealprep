/**
 * 27 반 화면 (결정 C-2 ~ C-7, P26 · P33 · P34 · P27)
 * - 참여자 모두(몇 명이든)의 닉네임 · 먹은 통 · 완료율 · 순위 · 사진. 순위는 완료율 → 먹은 통 수 (서버가 정함)
 * - 반 화면 실패는 이 화면 안에서만 안내 ("잠시 뒤 다시"). 끼니 체크와 이어지지 않음
 * - 그만두기: 확인 한 번, 판과 기록은 그대로 (P27)
 */
import { useId, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { Scene } from '@/components/common/Scene'
import { Sheet } from '@/components/common/Sheet'
import { InviteCodeCard } from '@/components/challenge/InviteCodeCard'
import { ChallengeCalendar } from '@/components/challenge/ChallengeCalendar'
import { ChallengeDaySheet } from '@/components/challenge/ChallengeDaySheet'
import { ParticipantList } from '@/components/challenge/ParticipantList'
import { PhotoGrid } from '@/components/challenge/PhotoGrid'
import { periodStatusText, periodText } from '@/domain/challenge/challenge'
import { useChallengeBoard, useChallengeCalendar, useChallengePhotos, useQuitChallenge } from '@/hooks/useChallenge'
import { PATHS } from '@/router/screens'
import { useKstToday } from '@/hooks/useSession'
import { ApiError } from '@/services/api/errors'
import './challenge.css'

export default function ChallengeBoardPage() {
  const { challengeId: raw } = useParams()
  const challengeId = raw && /^\d+$/.test(raw) ? Number(raw) : null
  const navigate = useNavigate()
  const { toast, announce } = useFeedback()
  const board = useChallengeBoard(challengeId)
  const photos = useChallengePhotos(challengeId)
  const calendar = useChallengeCalendar(challengeId)
  const today = useKstToday()
  const [dayOpen, setDayOpen] = useState<string | null>(null)
  const quit = useQuitChallenge()
  const [leaveOpen, setLeaveOpen] = useState(false)
  const leaveTitleId = useId()

  const data = board.data ?? null
  const photoList = photos.data?.pages.flatMap((p) => p.photos) ?? []
  const notJoined = board.error instanceof ApiError && board.error.code === 'PARTICIPATION_NOT_FOUND'

  const leave = () => {
    if (challengeId === null) return
    quit.mutate(challengeId, {
      onSuccess: () => {
        setLeaveOpen(false)
        toast('챌린지를 그만뒀어요. 판과 기록은 그대로예요')
        announce('챌린지를 그만뒀어요')
        navigate(PATHS.today, { state: { navDir: 'back' }, replace: true })
      },
    })
  }

  const header = <AppHeader title={data?.challenge.name ?? '우리 반'} back={PATHS.today} />

  if (challengeId === null || notJoined) {
    return (
      <>
        {header}
        <main id="main" className="page">
          <div className="empty-state">
            <p className="t-h3">이 반에 참여하고 있지 않아요</p>
            <p className="t-body1 t-sub">초대 번호가 있으면 참여할 수 있어요.</p>
            <Link className="btn btn-primary" to="/challenge/join" state={{ navDir: 'forward' }}>
              초대 번호 넣기
            </Link>
          </div>
        </main>
      </>
    )
  }

  return (
    <>
      {header}
      <main id="main" className="page stack-xxl">
        {board.isPending && (
          <div aria-busy="true">
            <div className="skeleton board-skeleton" aria-hidden="true" />
            <p className="sr-only" role="status">
              반 화면을 불러오는 중이에요
            </p>
          </div>
        )}

        {board.isError && !notJoined && (
          <div className="empty-state" role="alert">
            <p className="t-h3">반 화면을 불러오지 못했어요</p>
            <p className="t-body1 t-sub">잠시 뒤 다시 불러와 주세요. 끼니 체크에는 영향이 없어요.</p>
            <button type="button" className="btn btn-secondary" onClick={() => void board.refetch()}>
              다시 불러오기
            </button>
          </div>
        )}

        {data && (
          <>
            <Scene name="class" />
            <section className="card-guide is-good" aria-labelledby="summary-title">
              <Icon name="users" />
              <div className="card-guide__body board-summary">
                <h2 className="t-h3" id="summary-title">
                  {periodText(data.challenge)} · {data.challenge.days}일
                </h2>
                <p className="t-body2">{periodStatusText(data.periodStatus)}</p>
                <p className="board-summary__nums">
                  <span>
                    참여 <strong>{data.challenge.participantCount}명</strong>
                  </span>
                  <span>
                    내 판 <strong>{data.myPlan.madeCount}통 중 {data.myPlan.eatenCount}통</strong> 먹음
                  </span>
                </p>
              </div>
            </section>

            <section aria-labelledby="rank-title" className="stack-s">
              <h2 className="section-title" id="rank-title">
                순위
              </h2>
              <p className="t-body2 t-sub">완료율이 높은 순서예요. 같으면 먹은 통이 많은 사람이 위에 있어요.</p>
              <ParticipantList rows={data.participants} />
            </section>

            <section aria-labelledby="cal-title" className="stack-s">
              <h2 className="section-title" id="cal-title">
                먹은 날 달력
              </h2>
              <p className="t-body2 t-sub">날마다 누가 먹었는지 얼굴로 보여요. 날을 누르면 메뉴와 사진을 볼 수 있어요.</p>
              {calendar.isPending && <p className="t-body1 t-sub">달력을 불러오는 중이에요</p>}
              {calendar.isError && (
                <div role="alert" className="stack-s">
                  <p className="t-body1">달력을 불러오지 못했어요. 잠시 뒤 다시 불러와 주세요.</p>
                  <button type="button" className="btn btn-secondary" onClick={() => void calendar.refetch()}>
                    달력 다시 불러오기
                  </button>
                </div>
              )}
              {calendar.data && <ChallengeCalendar calendar={calendar.data} today={today} onDay={setDayOpen} />}
            </section>

            <section aria-labelledby="photos-title" className="stack-s">
              <h2 className="section-title" id="photos-title">
                먹음 사진
              </h2>
              {photos.isPending && <p className="t-body1 t-sub">사진을 불러오는 중이에요</p>}
              {photos.isError && (
                <div role="alert" className="stack-s">
                  <p className="t-body1">사진을 불러오지 못했어요. 잠시 뒤 다시 불러와 주세요.</p>
                  <button type="button" className="btn btn-secondary" onClick={() => void photos.refetch()}>
                    사진 다시 불러오기
                  </button>
                </div>
              )}
              {photos.data && (
                <PhotoGrid
                  challengeId={challengeId}
                  photos={photoList}
                  hasMore={!!photos.hasNextPage}
                  loadingMore={photos.isFetchingNextPage}
                  onMore={() => void photos.fetchNextPage()}
                />
              )}
            </section>

            <InviteCodeCard challenge={data.challenge} />

            <div className="t-center">
              <button type="button" className="btn btn-text is-sub" onClick={() => setLeaveOpen(true)}>
                챌린지 그만두기
              </button>
            </div>
          </>
        )}
      </main>

      <ChallengeDaySheet
        open={dayOpen !== null}
        challengeId={challengeId ?? 0}
        date={dayOpen}
        calendar={calendar.data ?? null}
        day={dayOpen ? (calendar.data?.days.find((d) => d.date === dayOpen) ?? null) : null}
        onClose={() => setDayOpen(null)}
      />

      <Sheet open={leaveOpen} onDismiss={() => !quit.isPending && setLeaveOpen(false)} labelledBy={leaveTitleId} id="sheet-leave">
        <h2 className="sheet__title" id={leaveTitleId}>
          챌린지를 그만둘까요?
        </h2>
        <p className="t-body1">판과 기록은 그대로 남아요. 반 화면 목록에서는 빠져요.</p>
        {quit.isError && (
          <p className="error-text" role="alert">
            {quit.error.message}
          </p>
        )}
        <div className="sheet__actions">
          <button type="button" className="btn btn-primary" onClick={leave} disabled={quit.isPending}>
            {quit.isPending ? '그만두는 중이에요' : '그만두기'}
          </button>
          <button type="button" className="btn btn-text" data-sheet-close disabled={quit.isPending}>
            닫기
          </button>
        </div>
      </Sheet>
    </>
  )
}
