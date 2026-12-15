/**
 * 26 초대 번호 넣기 (결정 C-1, P24 → P25, 프로토타입 24)
 * - 번호를 넣고 "찾기" → 챌린지 안내(이름 · 만든 사람 · 기간 · 참여 인원) → "참여하기"
 * - `?code=` 링크로 열면 번호가 채워져 바로 찾음. 번호는 앱이 열리자마자 주소에서 지우고 이 탭에만 둠 (services/device/inviteCode)
 * - 가입 · 로그인하러 갔다 돌아오는 주소에도 번호를 넣지 않음. 참여에 성공하면 지움 (useJoinChallenge)
 * - 진행 중인 판이 챌린지 기간과 겹치면 참여 때 바로 묶임 (누르기 전 안내, H-1). 겹치지 않으면 다음 판부터. 체험판은 403이라 가입 안내
 */
import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { MemberRequiredNotice } from '@/components/challenge/MemberRequiredNotice'
import { FROM_NEXT_PLAN_TEXT, JOIN_VISIBILITY_NOTE, LINKED_NOW_TEXT, LINK_RUNNING_PLAN_NOTE } from '@/config/challenge'
import { alreadyJoinedChallengeId, challengeBoardPath, isInviteCodeShape, isMemberRequired, normalizeInviteCode, periodText } from '@/domain/challenge/challenge'
import { useInviteLookup, useJoinChallenge } from '@/hooks/useChallenge'
import { useTodayQuery } from '@/hooks/useToday'
import { useSessionSub } from '@/hooks/useSession'
import { PATHS } from '@/router/screens'
import { loadInviteCode, saveInviteCode } from '@/services/device/inviteCode'
import './challenge.css'

export default function ChallengeJoinPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { toast, announce } = useFeedback()
  const inputId = useId()
  const [linkCode] = useState(() => normalizeInviteCode(params.get('code') || loadInviteCode()))
  const [text, setText] = useState(linkCode)
  // 링크로 온 번호는 바로 찾음
  const [submitted, setSubmitted] = useState(linkCode)
  const loggedOut = useSessionSub() === null
  const lookup = useInviteLookup(submitted)
  const join = useJoinChallenge()
  const runningPlan = useTodayQuery().data?.status === 'IN_PROGRESS'

  // 찾은 번호를 이 탭에 둠 (새로고침 · 가입이나 로그인 뒤에도 남게)
  useEffect(() => {
    if (submitted) saveInviteCode(submitted)
  }, [submitted])

  const shapeOk = isInviteCodeShape(normalizeInviteCode(text))
  const found = lookup.data ?? null
  const joinError = join.error
  const joinedId = alreadyJoinedChallengeId(joinError)

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!shapeOk) return
    join.reset()
    setSubmitted(normalizeInviteCode(text))
  }

  const onJoin = () => {
    if (!found || join.isPending) return
    join.mutate(found.challengeId, {
      onSuccess: (result) => {
        const message = `반에 참여했어요. ${result.countsFromNextPlan ? FROM_NEXT_PLAN_TEXT : LINKED_NOW_TEXT}`
        toast(message)
        announce(message)
        navigate(challengeBoardPath(result.challengeId), { state: { navDir: 'forward' }, replace: true })
      },
    })
  }

  return (
    <>
      <AppHeader title="초대 번호 넣기" back={PATHS.today} />
      <main id="main" className="page stack-xxl">
        <section aria-labelledby="join-title">
          <h2 className="t-h1" id="join-title">
            반 챌린지에 참여해요
          </h2>
          <p className="t-body1 challenge-lead">반 대화방에서 받은 초대 번호를 넣어 주세요.</p>
        </section>

        <form className="challenge-field" onSubmit={onSubmit}>
          <label className="field-label" htmlFor={inputId}>
            초대 번호
          </label>
          <div className="field">
            <input
              id={inputId}
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value.toUpperCase())}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
              maxLength={16}
              aria-describedby={`${inputId}-help`}
            />
          </div>
          <p className="field-help" id={`${inputId}-help`}>
            영문 대문자와 숫자 6자예요. 띄어쓰기나 - 는 넣어도 괜찮아요.
          </p>
          <button type="submit" className="btn btn-secondary challenge-find" disabled={!shapeOk || lookup.isFetching}>
            {lookup.isFetching ? '찾는 중이에요' : '찾기'}
          </button>
        </form>

        {lookup.isError && (
          <p className="error-text" role="alert">
            {lookup.error.message}
          </p>
        )}

        {found && (
          <section className="card stack-s" aria-labelledby="found-title">
            <h2 className="t-h2" id="found-title">
              {found.name}
            </h2>
            <p className="t-body1">
              {periodText(found)} · {found.days}일
            </p>
            <p className="t-body1 with-icon">
              <Icon name="users" />
              <span>
                {found.participantCount}명 참여 중{found.hostNickname ? ` · 만든 사람 ${found.hostNickname}` : ''}
              </span>
            </p>
            {found.joined ? (
              <>
                <p className="t-body1 t-bold">이미 참여하고 있어요</p>
                <Link className="btn btn-primary" to={challengeBoardPath(found.challengeId)} state={{ navDir: 'forward' }}>
                  반 화면 보기
                </Link>
              </>
            ) : (
              <>
                <p className="t-body2 t-sub" data-testid="join-visibility-note">
                  {JOIN_VISIBILITY_NOTE}
                </p>
                {runningPlan && (
                  <p className="t-body2 t-sub" data-testid="link-running-note">
                    {LINK_RUNNING_PLAN_NOTE}
                  </p>
                )}
                <button type="button" className="btn btn-primary" onClick={onJoin} disabled={join.isPending} aria-busy={join.isPending || undefined}>
                  {join.isPending ? '참여하는 중이에요' : '참여하기'}
                </button>
              </>
            )}
          </section>
        )}

        {loggedOut && isInviteCodeShape(submitted) && <MemberRequiredNotice loggedOut next={PATHS.challengeJoin} />}
        {isMemberRequired(joinError) && <MemberRequiredNotice next={PATHS.challengeJoin} />}
        {joinedId !== null && (
          <div className="card-guide" role="alert">
            <div className="card-guide__body stack-s">
              <p className="t-body1">{joinError?.message}</p>
              <Link className="btn btn-secondary" to={challengeBoardPath(joinedId)} state={{ navDir: 'forward' }}>
                참여 중인 반 보기
              </Link>
            </div>
          </div>
        )}
        {joinError && !isMemberRequired(joinError) && joinedId === null && (
          <p className="error-text" role="alert">
            {joinError.message}
          </p>
        )}
      </main>
    </>
  )
}
