/**
 * 체험판이 챌린지 만들기·참여에서 403(MEMBER_ACCOUNT_REQUIRED)을 받았을 때 (D-55)
 * - 지금 기록이 그대로 이어진다고 알리고 23 회원가입으로 안내. 탓하는 말 없음
 */
import { Link } from 'react-router'
import { PATHS } from '@/router/screens'

export function MemberRequiredNotice() {
  return (
    <div className="card-guide" role="alert">
      <div className="card-guide__body stack-s">
        <p className="t-h3">반 챌린지는 회원가입 뒤에 할 수 있어요</p>
        <p className="t-body1">회원가입하면 지금 기록이 그대로 이어져요.</p>
        <Link className="btn btn-primary" to={PATHS.signup} state={{ navDir: 'forward' }}>
          회원가입하기
        </Link>
      </div>
    </div>
  )
}
