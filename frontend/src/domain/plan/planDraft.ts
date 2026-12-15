/**
 * 판 짜기 셈 (02 먹을 날 · 03 통 수 · 08 만든 통 · 09 내 메뉴 · 14 보관 안내, 순수 함수)
 * - 문구는 uiux 4-2 · 4-3 · 4-8 · 4-9 · 4-14와 프로토타입 common.js(validateDays · guideCount · addMyMenu)와 같음
 * - 범위 숫자는 받아서 씀 (가입 뒤 P03 `ranges`, 가입 전 config/planDefaults)
 */
import { addDays, weekStart } from '@/utils/kstDate'
import type { RecipeSchema } from '@/types/api'
import type { ContainerMenu, IntRange, PlanGuideResponse } from './types'

/* ---------------------------------------------------------------- 02 먹을 날 */

/** 처음 골라 둔 먹을 날: 오늘 + offset부터 count일 */
export function defaultMealDates(today: string, count: number, offset: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(today, offset + i))
}

/** 오늘보다 앞선 날을 빼고 겹침 없이 차례대로 (둘러보던 값이 오래됐을 때) */
export function keepPickableDays(days: readonly string[], today: string): string[] {
  return [...new Set(days.filter((d) => d >= today))].sort()
}

export function mealDaysMinText(): string {
  return '먹을 날을 하루 이상 골라 주세요'
}

export function mealDaysMaxText(range: IntRange): string {
  return `먹을 날은 최대 ${range.max}일이에요`
}

/** 먹을 날 검사. 맞으면 null */
export function validateMealDays(days: readonly string[], range: IntRange): string | null {
  if (days.length < Math.max(1, range.min)) return mealDaysMinText()
  if (days.length > range.max) return mealDaysMaxText(range)
  return null
}

export interface ToggleResult {
  days: string[]
  /** 고르지 못했을 때 문구 (15일째) */
  error: string | null
}

/** 날 하나 누름: 고름 ↔ 뺌. 최대 날 수를 넘으면 고르지 않고 문구 */
export function toggleMealDay(days: readonly string[], day: string, range: IntRange): ToggleResult {
  if (days.includes(day)) return { days: days.filter((d) => d !== day), error: null }
  const next = [...days, day].sort()
  if (next.length > range.max) return { days: [...days], error: mealDaysMaxText(range) }
  return { days: next, error: null }
}

/* ---------------------------------------------------------------- 02 달력 */

export type CalendarCellKind = 'blank' | 'record' | 'empty-past' | 'pick'

export interface CalendarCell {
  date: string
  kind: CalendarCellKind
}

export interface CalendarModel {
  cells: CalendarCell[]
  /** "12월" 또는 "11월 · 1월" */
  monthLabel: string
  hasRecord: boolean
}

function monthOf(iso: string): number {
  return Number(iso.slice(5, 7))
}

/**
 * 달력 칸 (uiux 4-2 보이는 범위, 2026-12-09 사용자 팀 확정)
 * - 지난 쪽: 첫 판을 시작한 날이 든 주부터 (첫 판 전이면 오늘이 든 주). 그 전 날은 빈칸
 * - 지난 날: 기록 있음 = 눌러서 그날 기록, 기록 없음 = 흐림 + 누를 수 없음
 * - 오늘부터 오늘 + aheadDays까지 = 고르기. 그 뒤 토요일까지 빈칸
 */
export function calendarModel(
  today: string,
  firstPlanStartDate: string | null | undefined,
  recordedDates: readonly string[],
  aheadDays: number,
): CalendarModel {
  const first = firstPlanStartDate && firstPlanStartDate < today ? firstPlanStartDate : today
  const start = weekStart(first)
  const last = addDays(today, aheadDays)
  const end = addDays(weekStart(last), 6)
  const recorded = new Set(recordedDates)
  const cells: CalendarCell[] = []
  let hasRecord = false
  for (let d = start; d <= end; d = addDays(d, 1)) {
    let kind: CalendarCellKind
    if (d < first || d > last) kind = 'blank'
    else if (d < today) kind = recorded.has(d) ? 'record' : 'empty-past'
    else kind = 'pick'
    if (kind === 'record') hasRecord = true
    cells.push({ date: d, kind })
  }
  const m1 = monthOf(first)
  const m2 = monthOf(last)
  return { cells, monthLabel: m1 === m2 ? `${m1}월` : `${m1}월 · ${m2}월`, hasRecord }
}

/** P04에 물을 기간: 달력 끝(오늘 + aheadDays)부터 거꾸로 최대 기간 */
export function calendarQueryRange(today: string, aheadDays: number, maxSpanDays: number): { from: string; to: string } {
  const to = addDays(today, aheadDays)
  return { from: addDays(to, -(maxSpanDays - 1)), to }
}

/* ---------------------------------------------------------------- 03 통 수 안내 */

export interface GuideView {
  ruleNo: number
  /** 안내 통 수 (범위 안으로 맞춤) */
  suggested: number
  text: string
  /** 나만의 기준으로 안내함 (규칙 2 · 3 · 5) → 연한 라임 카드 + 과녁 */
  good: boolean
}

function clamp(n: number, range: IntRange): number {
  return Math.max(range.min, Math.min(range.max, n))
}

/**
 * 통 수 안내 (UFR-PREP-070 · 075 · 340, uiux 4-3 문구)
 * - guide가 없으면: failed=true → 규칙 4, 아니면(가입 전) 규칙 1
 * - 규칙 1 · 4는 고른 날 수, 2 · 3 · 5는 서버가 정한 기준 통 수(규칙 3은 이미 +1)
 * - 기준 통 수를 먹은 통 수처럼 말하지 않음 (규칙 2 "나만의 기준은 n통이에요")
 */
export function guideOf(
  guide: Pick<PlanGuideResponse, 'guideRuleNo' | 'baseContainerCount'> | null,
  failed: boolean,
  dayCount: number,
  range: IntRange,
  ruleLoadFailed: number,
): GuideView {
  const byDays = clamp(dayCount, range)
  if (!guide) {
    return failed
      ? { ruleNo: ruleLoadFailed, suggested: byDays, text: '지난 판 결과를 불러오지 못해 고른 날 수만큼 안내해요.', good: false }
      : { ruleNo: 1, suggested: byDays, text: '첫 판이라 고른 날 수만큼 안내해요.', good: false }
  }
  const base = guide.baseContainerCount
  if (guide.guideRuleNo === 1) return guideOf(null, false, dayCount, range, ruleLoadFailed)
  // 규칙 2 · 3 · 5인데 기준 통 수가 비어 옴 → 읽지 못한 것과 같게 규칙 4
  if (base === null || base === undefined) return guideOf(null, true, dayCount, range, ruleLoadFailed)
  const n = clamp(base, range)
  if (guide.guideRuleNo === 5) return { ruleNo: 5, suggested: n, text: `지난 기준 ${n}통을 그대로 안내해요.`, good: true }
  if (guide.guideRuleNo === 3) {
    return { ruleNo: 3, suggested: n, text: `지난번 양이 모자랐다고 했어요. 이번엔 ${n}통 어때요?`, good: true }
  }
  // 규칙 2: 기준 통 수는 "먹은 수"가 아님 (만든 통 − 양이 많아 남은 통). 기준이라고 말함 (제품 검증 1차 M5)
  return { ruleNo: 2, suggested: n, text: `나만의 기준은 ${n}통이에요. 이번엔 ${n}통 어때요?`, good: true }
}

/* ---------------------------------------------------------------- 08 만든 통 */

/** 통 번호(1부터)의 먹을 날 순서: 먹을 날 수를 넘는 통은 마지막 먹을 날 (P09 400 규칙 안) */
export function mealDayOrderOf(containerId: number, dayCount: number): number {
  return Math.max(1, Math.min(containerId, dayCount))
}

/** 통 번호 묶음 글자: [1,2,3,5] → "1 ~ 3 · 5" (세 개 이상 이어지면 물결로) */
export function numberRangeText(nums: readonly number[]): string {
  const sorted = [...new Set(nums)].sort((a, b) => a - b)
  const parts: string[] = []
  let i = 0
  while (i < sorted.length) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1
    if (j - i >= 2) parts.push(`${sorted[i]} ~ ${sorted[j]}`)
    else for (let k = i; k <= j; k += 1) parts.push(String(sorted[k]))
    i = j + 1
  }
  return parts.join(' · ')
}

export interface MenuGroup {
  key: string
  menu: ContainerMenu | null
  name: string
  ids: number[]
}

/** 같은 메뉴 통 묶음 (14 "1 ~ 3번째 통 · 제육볶음", 08 내 메뉴 줄). 처음 나온 차례 */
export function groupByMenu(
  boxes: ReadonlyArray<{ containerId: number; menu?: ContainerMenu | null }>,
  noMenuName: string,
): MenuGroup[] {
  const groups: MenuGroup[] = []
  const byKey = new Map<string, MenuGroup>()
  for (const b of [...boxes].sort((x, y) => x.containerId - y.containerId)) {
    const name = b.menu?.name?.trim() || noMenuName
    const key = b.menu ? `${b.menu.kind}|${b.menu.myMenuId ?? b.menu.recipeId ?? ''}|${name}` : 'none'
    let g = byKey.get(key)
    if (!g) {
      g = { key, menu: b.menu ?? null, name, ids: [] }
      byKey.set(key, g)
      groups.push(g)
    }
    g.ids.push(b.containerId)
  }
  return groups
}

/** 내 메뉴(번호 · 이름 · 그림 열쇠)를 통 메뉴 모양으로 (v1.0은 내 메뉴만, D-29). 열쇠가 없으면(옛 기기 저장분) null */
export function asContainerMenu(
  m: { myMenuId: number; name: string; imageKey?: string | null } | null | undefined,
): ContainerMenu | null {
  return m
    ? { kind: 'MY_MENU', recipeId: null, recipeVersion: null, name: m.name, myMenuId: m.myMenuId, imageKey: m.imageKey ?? null }
    : null
}

/* ---------------------------------------------------------------- 09 내 메뉴 이름 */

export function menuNameEmptyText(): string {
  return '메뉴 이름을 한 글자 이상 적어 주세요'
}

export function menuNameMaxText(range: IntRange): string {
  return `${range.max}자까지 적을 수 있어요`
}

/** 글자 수 (한글·그림 글자 한 개 = 1) */
export function charCount(s: string): number {
  return Array.from(s).length
}

/** 앞뒤 빈칸 뺀 이름 검사. 맞으면 null */
export function validateMenuName(raw: string, range: IntRange): string | null {
  const n = charCount(raw.trim())
  if (n < Math.max(1, range.min)) return menuNameEmptyText()
  if (n > range.max) return menuNameMaxText(range)
  return null
}

/** 입력칸에서 최대 글자를 넘는 몫을 자름. cut=true면 잘렸음 (21자째 문구) */
export function clipMenuName(raw: string, range: IntRange): { value: string; cut: boolean } {
  const chars = Array.from(raw)
  return chars.length > range.max ? { value: chars.slice(0, range.max).join(''), cut: true } : { value: raw, cut: false }
}

/* ---------------------------------------------------------------- 08 · 14 공통 보관 안내 */

export type CommonStorageGuide = RecipeSchema<'CommonStorageGuideResponse'>
export type SourceInfo = RecipeSchema<'SourceInfo'>

export interface StorageSourceGroup {
  source: SourceInfo
  lineNos: number[]
}

export interface StorageLinesView {
  /** 보일 줄 (출처 · 자료 발행일 · 확인한 날짜가 모두 있는 줄만, UFR-RCP-030) */
  lines: Array<{ lineNo: number; text: string }>
  /** 숨긴 줄이 있음 → "보관 방법 확인 안 됨" 한 줄 */
  hasUnverified: boolean
  /** 출처별 줄 번호 (같은 출처는 한 번만) */
  sources: StorageSourceGroup[]
}

export function storageLinesView(guide: CommonStorageGuide): StorageLinesView {
  const lines: StorageLinesView['lines'] = []
  const sources: StorageSourceGroup[] = []
  let hasUnverified = false
  for (const line of [...guide.lines].sort((a, b) => a.lineNo - b.lineNo)) {
    const g = line.guide
    const s = g.source
    const ok = g.status === 'VERIFIED' && !!g.text && !!s && !!s.name && !!s.publishedOn && !!s.checkedOn
    if (!ok || !s || !g.text) {
      hasUnverified = true
      continue
    }
    lines.push({ lineNo: line.lineNo, text: g.text })
    const same = sources.find(
      (x) => x.source.name === s.name && x.source.publishedOn === s.publishedOn && x.source.checkedOn === s.checkedOn,
    )
    if (same) same.lineNos.push(line.lineNo)
    else sources.push({ source: s, lineNos: [line.lineNo] })
  }
  return { lines, hasUnverified, sources }
}
