/**
 * 판 짜기 화면 파일 값 (외부 시퀀스 01 "화면 파일에 넣어 둔 첫 판 기본값", UFR-PREP-010 · 060 · 130)
 * - 가입 전에는 /api/prep/* 를 부르지 않으므로(SC7) 범위·기본값을 이 파일에서 읽음
 * - 가입한 뒤에는 서버 설정 값(P03 `ranges`)이 이김. 이 값이 서버와 달라지면 판 저장 때 prep-service가 400으로 알림
 * - 달력 기간 값은 uiux 4-2 (앞쪽 오늘부터 4주)와 P04 yaml (from부터 최대 26주, 가정)
 */
import type { IntRange } from '@/domain/plan/types'

export interface PlanRangesDefault {
  mealDays: IntRange
  containerCount: IntRange
}

/** 첫 판 기본값: 먹을 날 1 ~ 14, 통 수 1 ~ 28, 기본 7일, 안내 규칙 1 */
export const FIRST_PLAN_DEFAULTS = {
  ranges: { mealDays: { min: 1, max: 14 }, containerCount: { min: 1, max: 28 } } satisfies PlanRangesDefault,
  /** 처음 골라 둔 먹을 날 수 (내일부터) */
  defaultDayCount: 7,
  /** 처음 골라 둔 첫날 = 오늘 + 1 */
  defaultFirstDayOffset: 1,
  /** 안내 규칙 1 첫 판 */
  guideRuleNo: 1,
} as const

/** 안내 규칙 4: 안내 바탕(P03)을 불러오지 못해 고른 날 수만큼 안내 (화면이 고름) */
export const GUIDE_RULE_LOAD_FAILED = 4

/** 달력 앞쪽: 오늘부터 4주 (오늘 + 27일까지) */
export const CALENDAR_AHEAD_DAYS = 27

/** P04 한 번에 물을 수 있는 기간 (from부터 최대 26주, 가정) */
export const CALENDAR_MAX_SPAN_DAYS = 26 * 7

/** 내 메뉴 이름 길이 (앞뒤 빈칸 뺀 길이, P07 yaml 1 ~ 20자 가정 값) */
export const MY_MENU_NAME_RANGE: IntRange = { min: 1, max: 20 }
