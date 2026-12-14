import { Outlet } from 'react-router'
import { ReloginNavigator } from '@/hooks/useRelogin'
import { useNavAnimation } from './useNavAnimation'

/**
 * 단계 화면 틀 (아래 탭 없음, 아래 고정 버튼 .bottom-cta를 쓰는 화면)
 * - .bottom-cta가 있는 화면은 body.has-cta(·has-cta-2)를 화면 부품이 붙임 (BottomCta 부품 쓰면 저절로)
 */
export default function StepLayout() {
  useNavAnimation()
  return (
    <>
      <a className="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <ReloginNavigator />
      <Outlet />
    </>
  )
}
