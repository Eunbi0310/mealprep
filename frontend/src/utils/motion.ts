/**
 * 움직임 도우미 (uiux 6장). 움직임 줄이기 설정이면 모두 건너뜀
 */
import { useCallback, useEffect, useState } from 'react'

/** 카드 나타남·체크 톡·원 그래프 시간 (ms, 프로토타입 common.js와 같은 값) */
export const MOTION_MS = {
  appearHold: 800,
  sheetClose: 250,
  tok: 300,
  toastLeave: 200,
  doneHold: 800,
} as const

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/**
 * 화면을 처음 열 때만 data-appear를 붙였다 0.8초 뒤 뗌 (먹음·되돌리기 때 다시 나타나지 않게)
 * @example <div data-appear={appearing ? '' : undefined}>
 */
export function useAppear(): boolean {
  const [appearing, setAppearing] = useState(() => !prefersReducedMotion())
  useEffect(() => {
    if (!appearing) return
    const t = window.setTimeout(() => setAppearing(false), MOTION_MS.appearHold)
    return () => window.clearTimeout(t)
  }, [appearing])
  return appearing
}

/** 요소에 클래스를 붙였다 뗌 (체크 톡 .is-tok, 흔들림 .is-shake) */
export function replayClass(el: Element | null, className: string, holdMs: number = MOTION_MS.tok): void {
  if (!el || prefersReducedMotion()) return
  el.classList.remove(className)
  void (el as HTMLElement).offsetWidth
  el.classList.add(className)
  window.setTimeout(() => el.classList.remove(className), holdMs)
}

/** 화면을 누른 뒤에만 짧게 진동 (누르기 전이면 크롬이 막힘 기록을 남김) */
export function vibrateTap(): void {
  try {
    if (!navigator.vibrate) return
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return
    navigator.vibrate(10)
  } catch {
    // 진동을 못 하는 기기는 조용히 넘어감 (체크는 그대로)
  }
}

/** 글꼴을 크게(뿌리 24px 이상) 키운 기기인지 (10 오늘: 오늘의 통 카드를 맨 위로) */
export function useLargeText(threshold = 24): boolean {
  const read = useCallback(
    () => (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) >= threshold,
    [threshold],
  )
  const [large] = useState(read)
  return large
}
