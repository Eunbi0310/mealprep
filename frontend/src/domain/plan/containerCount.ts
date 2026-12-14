/**
 * 만든 통 수 고치기 검사 (12 · 13, UFR-PREP-160 · 200)
 * - 범위는 서버 설정 값(P03 `ranges.containerCount`)을 받아 씀. 화면에 숫자를 적어 두지 않음
 * - 문구는 uiux 4-12 · 프로토타입 MP.validateBoxCount와 같음
 */
import type { IntRange } from './types'

export function rangeErrorText(range: IntRange): string {
  return `${range.min}통부터 ${range.max}통까지 넣을 수 있어요`
}

export function rangeHelpText(range: IntRange): string {
  return `${range.min}통부터 ${range.max}통까지`
}

export function belowCheckedText(checked: number): string {
  return `이미 체크한 ${checked}통보다 적게는 못 줄여요`
}

/** 틀리면 문구, 맞으면 null */
export function validateContainerCount(n: number, range: IntRange, checked: number): string | null {
  if (!Number.isInteger(n) || n < range.min || n > range.max) return rangeErrorText(range)
  if (n < checked) return belowCheckedText(checked)
  return null
}

/** 12 "더 만들었어요"를 누르면 처음 보이는 값: 지금 통 수 + 1 (범위 끝이면 끝 값) */
export function suggestedMoreCount(current: number, range: IntRange): number {
  return Math.min(range.max, current + 1)
}
