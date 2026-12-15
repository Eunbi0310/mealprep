/**
 * 10 오늘 "우리 반" 카드 (v1.1, P31)
 * - 참여 중이면 반 화면(27)으로 가는 줄, 아니면 챌린지 만들기(25) · 초대 번호 넣기(26)
 * - 불러오지 못하면 카드를 그리지 않음: 끼니 체크 화면은 이 조회와 무관하게 동작
 */
import { Link } from 'react-router'
import { Icon } from '@/components/common/Icon'
import { challengeBoardPath, periodStatusText } from '@/domain/challenge/challenge'
import { useMyChallenges } from '@/hooks/useChallenge'
import { PATHS } from '@/router/screens'

export function ClassCard() {
  const query = useMyChallenges()
  const mine = query.data?.challenges[0] ?? null
  if (!query.data) return null

  if (mine) {
    return (
      <Link className="card-entry" to={challengeBoardPath(mine.challengeId)} state={{ navDir: 'forward' }}>
        <span className="card-entry__body">
          <span className="t-h3">
            <Icon name="users" />
            {mine.name}
          </span>
          <span className="t-body2">
            {periodStatusText(mine.periodStatus)} · 순위와 사진 보기
          </span>
        </span>
        <Icon name="chevronRight" />
      </Link>
    )
  }

  return (
    <section className="card stack-s" aria-labelledby="class-card-title">
      <h2 className="t-h3 with-icon" id="class-card-title">
        <Icon name="users" />
        <span>우리 반 챌린지</span>
      </h2>
      <p className="t-body2 t-sub">반 친구들과 같이 끝까지 먹어 봐요.</p>
      <div className="class-card__actions">
        <Link className="btn btn-secondary" to={PATHS.challengeNew} state={{ navDir: 'forward' }}>
          챌린지 만들기
        </Link>
        <Link className="btn btn-secondary" to={PATHS.challengeJoin} state={{ navDir: 'forward' }}>
          초대 번호 넣기
        </Link>
      </div>
    </section>
  )
}
