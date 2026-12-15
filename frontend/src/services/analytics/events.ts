/**
 * 행동 이벤트 목록 (이름 · 값은 여기 한 곳, 목록 밖은 컴파일이 안 됨)
 * - GTM 설정(tools/build-gtm-container.py EVENTS)이 이 이름에 맞춰져 있음. 더하거나 바꾸면 그쪽도 함께 고침
 * - 값은 정해 둔 글자와 숫자만. 글자를 자유로 받는 칸은 두지 않음 → 아이디 · 닉네임 · 메뉴 이름 · 초대 번호 · 날짜가 섞일 자리가 없음
 * - 판 · 통 · 챌린지 번호, 사진, 오류 원문도 넣지 않음
 * - source · medium · campaign · term · content 이름은 쓰지 않음 (GA4가 유입 경로로 읽음)
 */
import type { RouteScreenName } from '@/router/screens'

type YesNo = 'yes' | 'no'
type NoParams = Record<string, never>

/** 끼니를 누른 화면 (10 오늘 · 13 이번 판) */
export type CheckPlace = 'today' | 'plan'

export interface MealCheckParams {
  status: 'eaten' | 'not_eaten' | 'discarded'
  check_method: 'at_the_time' | 'correction'
  with_photo: YesNo
  place: CheckPlace
  /** 화면을 연 뒤 걸린 초 (0 이상 정수). 모르면 넣지 않음 */
  seconds_to_check?: number
}

export interface PlanResultViewParams {
  made_count: number
  eaten_count: number
  /** 0 ~ 100 정수. 통 기록 없는 판은 넣지 않음 */
  completion_rate?: number
  opened_from: 'flow' | 'history'
}

export type AnalyticsEvent =
  | { name: 'app_screen_view'; params: { screen_name: RouteScreenName | 'not_found' } }
  | { name: 'trial_start'; params: NoParams }
  | { name: 'sign_up'; params: { method: 'member' | 'trial_convert' } }
  | { name: 'login'; params: { method: 'login_id' } }
  | { name: 'logout'; params: NoParams }
  | { name: 'plan_start'; params: { meal_count: number; container_count: number; suggested_count: number; followed_guide: YesNo } }
  | { name: 'containers_record'; params: { container_count: number } }
  | { name: 'meal_check'; params: MealCheckParams }
  | { name: 'meal_check_undo'; params: { place: CheckPlace } }
  | { name: 'review_complete'; params: NoParams }
  | { name: 'plan_result_view'; params: PlanResultViewParams }
  | { name: 'next_plan_set'; params: { days: number } }
  | { name: 'challenge_create'; params: { days: number } }
  | { name: 'challenge_join'; params: NoParams }
  | { name: 'challenge_quit'; params: NoParams }
  | { name: 'invite_share'; params: { share_method: 'share_sheet' | 'copy' } }
  | { name: 'notification_consent'; params: { accepted: YesNo } }
  | { name: 'account_withdraw'; params: NoParams }
