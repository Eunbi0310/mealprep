import { useEffect } from 'react'
import { Navigate, Outlet } from 'react-router'
import { TabBar } from '@/components/common/TabBar'
import { ReloginNavigator } from '@/hooks/useRelogin'
import { useSessionSub } from '@/hooks/useSession'
import { PATHS } from '@/router/screens'
import { useNavAnimation } from './useNavAnimation'

/**
 * 아래 탭 화면 틀 (10 오늘 · 13 이번 판 · 20 돌아보기 · 21 내 정보)
 * - body.has-tabbar: 본문·알림 띠 아래 여백 (components.css 5장)
 * - 로그인이 없으면(로그아웃 뒤 주소로 들어옴 · 갱신 401) 01로 보냄 (15-2, 로딩 막대에서 멈추지 않게)
 * - 화면마다 위 줄(AppHeader)과 <main id="main">은 화면 부품이 그림
 */
export default function TabLayout() {
  useNavAnimation()
  const sub = useSessionSub()
  useEffect(() => {
    document.body.classList.add('has-tabbar')
    return () => document.body.classList.remove('has-tabbar')
  }, [])
  if (!sub) return <Navigate to={PATHS.start} replace state={{ navDir: 'fade' }} />
  return (
    <>
      <a className="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <ReloginNavigator />
      <Outlet />
      <TabBar />
    </>
  )
}
