/**
 * 돌아볼 판이 없거나(판 진행 중) 서버가 아직 판이 끝나지 않았다고 할 때 (P17 409 PLAN_IN_PROGRESS)
 */
import { Link } from 'react-router'
import { PATHS } from '@/router/screens'

export function ReviewNotice({ message }: { message?: string }) {
  return (
    <div className="card-info stack-s" role="status">
      <p className="t-body1">{message ?? '지금은 돌아볼 판이 없어요.'}</p>
      <Link className="btn btn-secondary" to={PATHS.today} state={{ navDir: 'back' }}>
        오늘로 가기
      </Link>
    </div>
  )
}

/** 처음 불러오는 동안 (뼈대) */
export function ReviewSkeleton({ text }: { text: string }) {
  return (
    <div className="stack-xxl" aria-busy="true">
      <div className="skeleton" style={{ height: 96 }} aria-hidden="true" />
      <div className="skeleton" style={{ height: 240 }} aria-hidden="true" />
      <p className="sr-only" role="status">
        {text}
      </p>
    </div>
  )
}
