/**
 * 체험판이 챌린지 만들기·참여에서 403(MEMBER_ACCOUNT_REQUIRED)을 받았을 때 (D-55)
 * - 지금 기록이 그대로 이어진다고 알리고 23 회원가입으로 안내. 탓하는 말 없음
 * - 로그인 전에 초대 링크를 연 사람(loggedOut)에게도 같은 두 길을 보임 (이어질 기록이 없으니 그 말은 뺌)
 * - 이미 계정이 있으면 24 로그인으로 (H-5). 둘 다 끝나면 next(하던 화면)로 되돌아옴
 */
import { Link } from 'react-router'
import { PATHS } from '@/router/screens'

export function MemberRequiredNotice({ next, loggedOut = false }: { next: string; loggedOut?: boolean }) {
  return (
    <div className="card-guide" role="alert">
      <div className="card-guide__body stack-s">
        <p className="t-h3">{loggedOut ? '회원가입하거나 로그인하면 참여할 수 있어요' : '반 챌린지는 회원가입 뒤에 할 수 있어요'}</p>
        <p className="t-body1">{loggedOut ? '끝나면 이 초대 화면으로 돌아와요.' : '회원가입하면 지금 기록이 그대로 이어져요.'}</p>
        <Link className="btn btn-primary" to={PATHS.signup} state={{ navDir: 'forward', next }}>
          회원가입하기
        </Link>
        <Link className="btn btn-text is-wide" to={PATHS.login} state={{ navDir: 'forward', next }}>
          이미 계정이 있어요 · 로그인
        </Link>
      </div>
    </div>
  )
}
