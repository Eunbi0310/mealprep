import { useEffect } from 'react'
import { useLocation } from 'react-router'

const NAV_CLASSES = ['nav-forward', 'nav-back', 'nav-fade'] as const
export type NavDir = 'forward' | 'back' | 'fade'

/**
 * 화면 넘김 움직임 (프로토타입 body.nav-*): Link·navigate의 state.navDir로 정함
 * @example navigate(PATHS.today, { state: { navDir: 'fade' } })
 */
export function useNavAnimation(): void {
  const location = useLocation()
  useEffect(() => {
    const dir = (location.state as { navDir?: NavDir } | null)?.navDir
    document.body.classList.remove(...NAV_CLASSES)
    if (dir) document.body.classList.add(`nav-${dir}`)
  }, [location.key, location.state])
}
