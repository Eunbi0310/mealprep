import { useEffect } from 'react'
import { Outlet } from 'react-router'
import { TabBar } from '@/components/common/TabBar'
import { ReloginNavigator } from '@/hooks/useRelogin'
import { useNavAnimation } from './useNavAnimation'

/**
 * 아래 탭 화면 틀 (10 오늘 · 13 이번 판 · 20 돌아보기 · 21 내 정보)
 * - body.has-tabbar: 본문·알림 띠 아래 여백 (components.css 5장)
 * - 화면마다 위 줄(AppHeader)과 <main id="main">은 화면 부품이 그림
 */
export default function TabLayout() {
  useNavAnimation()
  useEffect(() => {
    document.body.classList.add('has-tabbar')
    return () => document.body.classList.remove('has-tabbar')
  }, [])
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
