import { Link } from 'react-router'
import { Scene } from '@/components/common/Scene'
import { PATHS } from '@/router/screens'

export default function NotFound() {
  return (
    <main id="main" className="page stack t-center">
      <Scene name="notfound" />
      <h1 className="t-h1">찾는 화면이 없어요</h1>
      <Link className="btn btn-secondary" to={PATHS.today}>
        오늘 화면으로 가기
      </Link>
    </main>
  )
}
