/**
 * 화면 열림 이벤트 (app_screen_view, 라우터 뿌리 틀에서 한 번 씀)
 * - 경로가 바뀔 때마다 한 번. 쿼리만 바뀌면 보내지 않음
 * - 열자마자 다른 화면으로 넘기는 곳(로그인된 01 → 10 등)은 보이지 않은 화면이라 세지 않음: 한 박자 뒤 지금 경로가 그대로일 때만 보냄
 */
import { useEffect, useRef } from 'react'
import { matchPath, useLocation } from 'react-router'
import { ROUTE_SCREENS, type RouteScreenName } from '@/router/screens'
import { track } from '@/services/analytics/track'

/** 경로 → 화면 이름 (모르는 주소는 not_found). 주소 자체는 보내지 않음 */
export function screenNameOf(pathname: string): RouteScreenName | 'not_found' {
  return ROUTE_SCREENS.find((s) => matchPath({ path: s.path, end: true }, pathname))?.name ?? 'not_found'
}

/** currentPath: 라우터가 지금 있는 경로 (그리기보다 먼저 바뀜) */
export function useScreenView(currentPath: () => string): void {
  const { pathname } = useLocation()
  const sent = useRef<string | null>(null)
  const current = useRef(currentPath)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (sent.current === pathname || current.current() !== pathname) return
      sent.current = pathname
      track({ name: 'app_screen_view', params: { screen_name: screenNameOf(pathname) } })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [pathname])
}
