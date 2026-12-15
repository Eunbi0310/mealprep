/**
 * 행동 이벤트 보내기 (dataLayer에 넣기만 함, 이벤트 목록은 events.ts)
 * - GTM은 앞 이벤트 값을 기억하므로 event_params를 먼저 비움 (안 비우면 다음 이벤트에 섞임)
 * - GTM이 꺼져 있으면 아무 일도 하지 않음. 예외를 밖으로 던지지 않음
 */
import { kstDateTime } from '@/utils/kstDate'
import type { AnalyticsEvent, PlanResultViewParams } from './events'
import { activeGtmId } from './gtm'

export function track(event: AnalyticsEvent): void {
  try {
    if (!activeGtmId()) return
    window.dataLayer ??= []
    window.dataLayer.push({ event_params: null })
    window.dataLayer.push({ event: event.name, event_params: { ...event.params, site: 'app' } })
  } catch {
    // 분석이 안 돼도 앱은 그대로
  }
}

/** 화면을 연 시각부터 누른 때까지 초 (meal_check seconds_to_check). 연 시각을 모르면 빈 값 */
export function secondsToCheck(screenOpenedAt: string | null | undefined, pressedAt: string = kstDateTime()): { seconds_to_check?: number } {
  const ms = screenOpenedAt ? Date.parse(pressedAt) - Date.parse(screenOpenedAt) : NaN
  return Number.isFinite(ms) ? { seconds_to_check: Math.max(0, Math.round(ms / 1000)) } : {}
}

const RESULT_SEEN_KEY = 'mealprep.resultViewSent'
/** 저장소를 못 쓰는 기기에서 이번 실행 동안만 */
const resultSeen = new Set<number>()

/** plan_result_view: 한 방문(탭)에서 판마다 한 번. 새로고침해도 다시 세지 않음. 판 번호는 기기 안에만 두고 보내지 않음 */
export function trackPlanResultOnce(planId: number, params: PlanResultViewParams): void {
  let seen = [...resultSeen]
  try {
    seen = seen.concat(JSON.parse(window.sessionStorage.getItem(RESULT_SEEN_KEY) ?? '[]') as number[])
  } catch {
    // 메모리 값으로만 셈
  }
  if (seen.includes(planId)) return
  resultSeen.add(planId)
  try {
    window.sessionStorage.setItem(RESULT_SEEN_KEY, JSON.stringify([...new Set([...seen, planId])]))
  } catch {
    // 메모리 값으로만 셈
  }
  track({ name: 'plan_result_view', params })
}
