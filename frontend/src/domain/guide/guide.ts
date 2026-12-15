/**
 * 따라하기 안내 규칙 (G-6, 화면 없는 순수 함수)
 * - 끝낸 단계(done)와 "건너뛰기"(skipped)는 기기에 기억해 다시 안 나옴
 * - 한 화면에는 단계 하나. 끝나지 않은 단계가 있는 화면에 들어오면 그 단계를 보여 줌
 */
import { GUIDE_STEPS, type GuideStep } from '@/config/guide'

export interface GuideState {
  done: string[]
  skipped: boolean
}

export const EMPTY_GUIDE_STATE: GuideState = { done: [], skipped: false }

/** 기기에 적힌 글을 읽음. 깨졌거나 모르는 값이면 처음 상태 (안내가 다시 뜨는 쪽이 안전) */
export function parseGuideState(raw: string | null): GuideState {
  if (!raw) return EMPTY_GUIDE_STATE
  try {
    const v = JSON.parse(raw) as Partial<GuideState> | null
    const known = new Set(GUIDE_STEPS.map((s) => s.id))
    const done = Array.isArray(v?.done) ? v.done.filter((id): id is string => typeof id === 'string' && known.has(id)) : []
    return { done: [...new Set(done)], skipped: v?.skipped === true }
  } catch {
    return EMPTY_GUIDE_STATE
  }
}

export function completeStep(state: GuideState, id: string): GuideState {
  return state.done.includes(id) ? state : { ...state, done: [...state.done, id] }
}

/** 건너뛰기: 남은 단계 모두 다시 안 나옴 */
export function skipAll(state: GuideState): GuideState {
  return { ...state, skipped: true }
}

/** 따라하기 다시 시작 */
export function resetGuide(): GuideState {
  return EMPTY_GUIDE_STATE
}

/** 이 경로에서 지금 보여 줄 단계 (없으면 null) */
export function currentStep(pathname: string, state: GuideState): GuideStep | null {
  if (state.skipped) return null
  const step = GUIDE_STEPS.find((s) => s.path === pathname)
  return step && !state.done.includes(step.id) ? step : null
}

export function stepNumber(step: GuideStep): { index: number; total: number; isLast: boolean; next: GuideStep | null } {
  const i = GUIDE_STEPS.findIndex((s) => s.id === step.id)
  return { index: i + 1, total: GUIDE_STEPS.length, isLast: i === GUIDE_STEPS.length - 1, next: GUIDE_STEPS[i + 1] ?? null }
}

export function allDone(state: GuideState): boolean {
  return state.skipped || GUIDE_STEPS.every((s) => state.done.includes(s.id))
}

export interface Rect {
  top: number
  left: number
  width: number
  height: number
}

export interface BubblePlacement {
  top: number
  /** 밝힌 곳 위/아래/(자리 없음)화면 위쪽 */
  side: 'below' | 'above' | 'top'
}

/**
 * 말풍선 세로 자리: 밝힌 곳을 가리지 않게 아래 → 위 → 화면 위쪽 순서로 자리를 찾음 (하루 10초 체크를 막지 않으려고)
 * - viewportH: 화면 높이, bubbleH: 말풍선 높이, edge/topReserve/bottomReserve: 가장자리 · 위 줄 · 아래 탭이 가리는 높이
 */
export function placeBubble(
  target: Rect | null,
  bubbleH: number,
  viewportH: number,
  edge: number,
  topReserve: number,
  bottomReserve: number,
  prefer: 'below' | 'above' = 'below',
): BubblePlacement {
  if (!target) return { top: topReserve + edge, side: 'top' }
  const below = target.top + target.height + edge
  const above = target.top - edge - bubbleH
  const belowFits = below + bubbleH <= viewportH - bottomReserve
  const aboveFits = above >= topReserve
  if (prefer === 'above' && aboveFits) return { top: above, side: 'above' }
  if (belowFits) return { top: below, side: 'below' }
  if (aboveFits) return { top: above, side: 'above' }
  return { top: topReserve + edge, side: 'top' }
}

/** 밝힌 곳이 화면 안에 보이는지 */
export function isRectVisible(r: Rect, viewportH: number, viewportW: number): boolean {
  return r.width > 0 && r.height > 0 && r.top + r.height > 0 && r.top < viewportH && r.left + r.width > 0 && r.left < viewportW
}
