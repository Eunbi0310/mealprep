/**
 * 25 챌린지 만들기 (결정 C-1 · D-61, 프로토타입 24)
 * - 반 이름(선택, 1 ~ 40자, 비우면 서버가 "우리 반 n일 완주 챌린지"), 시작일(오늘 ~ 오늘 + 30일)과 일수(1 ~ 14, 기본 7)를 고르면 초대 번호가 생기고, 만든 사람은 바로 참여됨
 * - 만든 뒤 같은 화면에서 초대 번호 · 복사 · 공유. "반 화면 보기"로 27
 * - 체험판(403 MEMBER_ACCOUNT_REQUIRED)은 가입 안내, 다른 반 참여 중(409)이면 그 반으로 가는 길
 */
import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { BottomCta } from '@/components/common/BottomCta'
import { Stepper } from '@/components/common/Stepper'
import { InviteCodeCard } from '@/components/challenge/InviteCodeCard'
import { MemberRequiredNotice } from '@/components/challenge/MemberRequiredNotice'
import { CHALLENGE_FORM, CHALLENGE_NAME_MAX, FROM_NEXT_PLAN_TEXT, LINKED_NOW_TEXT, LINK_RUNNING_PLAN_NOTE } from '@/config/challenge'
import { alreadyJoinedChallengeId, challengeBoardPath, challengeNameBody, challengeNameOk, endDateOf, isMemberRequired, periodText, startDateInRange } from '@/domain/challenge/challenge'
import { useCreateChallenge } from '@/hooks/useChallenge'
import { useKstToday } from '@/hooks/useSession'
import { useTodayQuery } from '@/hooks/useToday'
import { PATHS } from '@/router/screens'
import { addDays } from '@/utils/kstDate'
import './challenge.css'

export default function ChallengeNewPage() {
  const today = useKstToday()
  const navigate = useNavigate()
  const create = useCreateChallenge()
  const runningPlan = useTodayQuery().data?.status === 'IN_PROGRESS'
  const dateId = useId()
  const nameId = useId()
  const [name, setName] = useState('')
  const [startDate, setStartDate] = useState(today)
  const [days, setDays] = useState<number>(CHALLENGE_FORM.defaultDays)

  const maxDate = addDays(today, CHALLENGE_FORM.startMaxAheadDays)
  const nameOk = challengeNameOk(name, CHALLENGE_NAME_MAX)
  const dateOk = startDateInRange(startDate, today, CHALLENGE_FORM.startMaxAheadDays)
  const endDate = dateOk ? endDateOf(startDate, days) : null
  const created = create.data?.challenge ?? null
  const countsFromNext = create.data?.countsFromNextPlan ?? true
  const error = create.error
  const joinedId = alreadyJoinedChallengeId(error)

  const submit = () => {
    if (!dateOk || !nameOk || create.isPending) return
    create.mutate({ startDate, days, name: challengeNameBody(name) })
  }

  const header = <AppHeader title="챌린지 만들기" back={PATHS.today} />

  if (created) {
    return (
      <>
        {header}
        <main id="main" className="page stack-xxl">
          <section aria-labelledby="made-title">
            <h2 className="t-h1" id="made-title">
              챌린지를 만들었어요
            </h2>
            <p className="t-body1 challenge-lead">
              {created.name} · {periodText(created)}
            </p>
            <p className="t-body1 challenge-lead" data-testid="linked-result">
              {countsFromNext ? FROM_NEXT_PLAN_TEXT : LINKED_NOW_TEXT}
            </p>
            <p className="t-body1 challenge-lead">초대 번호를 반 대화방에 공유해 주세요.</p>
          </section>
          <InviteCodeCard challenge={created} />
        </main>
        <BottomCta>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate(challengeBoardPath(created.challengeId), { state: { navDir: 'forward' } })}
          >
            반 화면 보기
          </button>
        </BottomCta>
      </>
    )
  }

  return (
    <>
      {header}
      <main id="main" className="page stack-xxl">
        <section aria-labelledby="new-title">
          <h2 className="t-h1" id="new-title">
            우리 반 완주 챌린지
          </h2>
          <p className="t-body1 challenge-lead">시작일과 일수를 정하면 초대 번호가 생겨요. 판을 끝까지 체크하면 완주예요.</p>
        </section>

        <div className="challenge-form">
          <div className="challenge-field">
            <label className="field-label" htmlFor={nameId}>
              반 이름 (안 적어도 돼요)
            </label>
            <div className={`field${nameOk ? '' : ' is-error'}`}>
              <input
                id={nameId}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={`우리 반 ${days}일 완주 챌린지`}
                autoComplete="off"
                aria-invalid={!nameOk || undefined}
                aria-describedby={`${nameId}-help`}
              />
              <span className="field-count" aria-hidden="true">
                {Array.from(name.trim()).length}/{CHALLENGE_NAME_MAX}
              </span>
            </div>
            <p className={nameOk ? 'field-help' : 'error-text'} id={`${nameId}-help`} role={nameOk ? undefined : 'alert'}>
              {nameOk ? '반 친구들에게 보여요. 비우면 위 예시 이름이 붙어요.' : `${CHALLENGE_NAME_MAX}자까지 적을 수 있어요`}
            </p>
          </div>

          <div className="challenge-field">
            <label className="field-label" htmlFor={dateId}>
              시작일
            </label>
            <div className={`field${dateOk ? '' : ' is-error'}`}>
              <input id={dateId} type="date" value={startDate} min={today} max={maxDate} onChange={(e) => setStartDate(e.target.value)} aria-invalid={!dateOk || undefined} />
            </div>
            {!dateOk && (
              <p className="error-text" role="alert">
                오늘부터 {CHALLENGE_FORM.startMaxAheadDays}일 안의 날짜를 골라 주세요
              </p>
            )}
          </div>

          <Stepper
            label="챌린지 일수"
            min={CHALLENGE_FORM.days.min}
            max={CHALLENGE_FORM.days.max}
            value={days}
            onChange={setDays}
            unit="일"
            rangeText={`${CHALLENGE_FORM.days.min}일부터 ${CHALLENGE_FORM.days.max}일까지`}
          />

          {endDate && (
            <p className="t-body1 challenge-preview" aria-live="polite">
              {periodText({ startDate, endDate })} ({days}일)
            </p>
          )}
        </div>

        {runningPlan && (
          <p className="card-info t-body1" data-testid="link-running-note">
            {LINK_RUNNING_PLAN_NOTE}
          </p>
        )}
        {isMemberRequired(error) && <MemberRequiredNotice next={PATHS.challengeNew} />}
        {joinedId !== null && (
          <div className="card-guide" role="alert">
            <div className="card-guide__body stack-s">
              <p className="t-body1">{error?.message}</p>
              <Link className="btn btn-secondary" to={challengeBoardPath(joinedId)} state={{ navDir: 'forward' }}>
                참여 중인 반 보기
              </Link>
            </div>
          </div>
        )}
        {error && !isMemberRequired(error) && joinedId === null && (
          <p className="error-text" role="alert">
            {error.message}
          </p>
        )}
      </main>
      <BottomCta>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={!dateOk || !nameOk || create.isPending} aria-busy={create.isPending || undefined}>
          {create.isPending ? '만드는 중이에요' : '챌린지 만들기'}
        </button>
      </BottomCta>
    </>
  )
}
