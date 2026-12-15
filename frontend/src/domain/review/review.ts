/**
 * 판 끝 돌아보기 셈 (15 빈칸 메우기 · 16 까닭과 양 · 17 판 결과 · 18 다음 판 날짜, 순수 함수)
 * - 요청 모양은 prep yaml P18 · P19 · P22 그대로. 화면 글자는 uiux 4-15 ~ 4-18 · 프로토타입 문구 그대로
 */
import { statsOf, type PlanStats } from '@/domain/plan/planView'
import type { BoxCell } from '@/components/common/BoxStrip'
import type { BlankFillRequest, ContainerStatus, IntRange, ReflectionRequest, SnapshotContainer } from '@/domain/plan/types'
import type { PrepSchema } from '@/types/api'
import { addDays, diffDays } from '@/utils/kstDate'

export type Reason = PrepSchema<'Reason'>
export type DecidedStatus = PrepSchema<'DecidedStatus'>
export type PortionAnswer = NonNullable<ReflectionRequest['portionAnswer']>
export type ResultNumbers = PrepSchema<'ResultNumbers'>
export type PersonalStandard = PrepSchema<'PersonalStandard'>

/** 16 까닭 칩 (차례 · 글자, 프로토타입 MP.REASONS). 글 쓰는 칸 0개, "기타"도 고르기만 (PRD 8.8 R4) */
export const REASONS: ReadonlyArray<{ value: Reason; label: string }> = [
  { value: 'TOO_MUCH', label: '양이 많아 남음' },
  { value: 'SCHEDULE', label: '일정·약속' },
  { value: 'UNSURE_SAFE', label: '먹어도 되는지 애매함' },
  { value: 'BORED', label: '질림' },
  { value: 'LOOKED_SPOILED', label: '상함이 보임' },
  { value: 'OTHER', label: '기타' },
]

/** 16 양 칩 (모두 먹은 판) */
export const PORTIONS: ReadonlyArray<{ value: Extract<PortionAnswer, 'JUST_RIGHT' | 'NOT_ENOUGH'>; label: string }> = [
  { value: 'JUST_RIGHT', label: '딱 맞음' },
  { value: 'NOT_ENOUGH', label: '모자랐음' },
]

/** 15 빈칸 고르기 세 칸 */
/** 챌린지 판에서 먹음은 사진과 함께 (밀린 체크 · 결과 고치기 안내, 서버 409 PHOTO_REQUIRED도 같은 말) */
export const PHOTO_ON_REVIEW_NOTE = '먹은 통은 이번 판에서 사진과 함께 남겨요'

export const BLANK_CHOICES: readonly DecidedStatus[] = ['EATEN', 'NOT_EATEN', 'DISCARDED_SPOILED']

export interface ReviewLists {
  /** 빈칸 (안 정함) */
  blanks: SnapshotContainer[]
  /** 까닭을 묻는 통 (못 먹음) */
  missed: SnapshotContainer[]
  /** 따로 묻지 않는 통 (상해서 버림 → 까닭 "상함이 보임") */
  spoiled: SnapshotContainer[]
  /** 모든 통을 먹음 → 양을 물음 */
  allEaten: boolean
}

export function reviewListsOf(containers: readonly SnapshotContainer[]): ReviewLists {
  const sorted = [...containers].sort((a, b) => a.containerId - b.containerId)
  return {
    blanks: sorted.filter((c) => c.status === 'UNDECIDED'),
    missed: sorted.filter((c) => c.status === 'NOT_EATEN'),
    spoiled: sorted.filter((c) => c.status === 'DISCARDED_SPOILED'),
    allEaten: sorted.length > 0 && sorted.every((c) => c.status === 'EATEN'),
  }
}

/**
 * 15 "다음" 요청 (P18). 고른 것이 없으면 null (보내지 않음, "지금은 넘어갈게요"와 같음)
 * - 빈칸을 모두 먹음으로 골랐으면 allEaten 한 번 (yaml 예시 allEaten)
 */
export function blankFillBody(blanks: readonly SnapshotContainer[], picks: ReadonlyMap<number, DecidedStatus>): BlankFillRequest | null {
  const fills = blanks
    .filter((b) => picks.has(b.containerId))
    .map((b) => ({ containerId: b.containerId, newStatus: picks.get(b.containerId) as DecidedStatus }))
  if (!fills.length) return null
  if (fills.length === blanks.length && fills.every((f) => f.newStatus === 'EATEN')) return { allEaten: true }
  return { fills }
}

export interface ReflectionDraft {
  /** 통마다 고른 까닭 */
  reasons: ReadonlyMap<number, Reason>
  /** "모두 같은 까닭이에요" 켬 */
  same: boolean
  /** 모두 같은 까닭에서 고른 까닭 */
  sameReason: Reason | null
  /** 양 (모두 먹은 판) */
  portion: PortionAnswer | null
}

/**
 * 16 요청 (P19). 넘어가기(skip)도 보냄: 못 먹은 통은 SKIPPED, 모두 먹은 판은 양 SKIPPED (UFR-PREP-340 시나리오 3)
 * - 묻는 통이 없고 양도 묻지 않는 판(상해서 버림만 · 빈칸만 남음)도 빈 요청 {}을 보냄: 나만의 기준은 P19에서만 정해짐
 *   (record_reflection). 안 보내면 다음 판 안내가 기준 없이 감 (Phase 3 실제 서버 연동에서 드러남, D-37 · D-38 빈 칸 = 없음)
 * - 쓰지 않는 칸은 null 대신 빼고 보냄 (모두 선택 칸. sameReasonForAll은 allOf + nullable이라 null을 막는 검사기가 있음 · Prism 확인)
 */
export function reflectionBody(lists: ReviewLists, draft: ReflectionDraft, skip = false): ReflectionRequest {
  if (lists.allEaten) {
    return { portionAnswer: skip ? 'SKIPPED' : (draft.portion ?? 'SKIPPED') }
  }
  if (!lists.missed.length) return {}
  if (!skip && draft.same && draft.sameReason && lists.missed.length >= 2) {
    return { sameReasonForAll: draft.sameReason }
  }
  return {
    containerAnswers: lists.missed.map((c) => ({
      containerId: c.containerId,
      answer: skip ? 'SKIPPED' : (draft.reasons.get(c.containerId) ?? 'SKIPPED'),
    })),
  }
}

/** 까닭이나 양을 하나라도 답했는지 (모두 넘어감 · 빈 요청이면 false) */
export function hasReflectionAnswer(body: ReflectionRequest): boolean {
  if (body.sameReasonForAll) return true
  if (body.portionAnswer && body.portionAnswer !== 'SKIPPED') return true
  return (body.containerAnswers ?? []).some((a) => a.answer !== 'SKIPPED')
}

/** 16 줄 제목에 보일 상태: 못 먹음 통에 "상함이 보임"을 고르면 "상해서 버림" (FR-07-3) */
export function shownStatusOf(status: ContainerStatus, reason: Reason | null | undefined): ContainerStatus {
  return status === 'NOT_EATEN' && reason === 'LOOKED_SPOILED' ? 'DISCARDED_SPOILED' : status
}

/** 판 결과 숫자 → 화면 숫자 (완료율은 소수 첫째 자리에서 반올림한 정수 %, 만든 통 0이면 null, NFR-C4) */
export function resultStatsOf(n: ResultNumbers): PlanStats {
  const checked = n.eatenCount + n.notEatenCount + n.safeDiscardCount
  return {
    made: n.madeCount,
    eaten: n.eatenCount,
    notEaten: n.notEatenCount,
    spoiled: n.safeDiscardCount,
    undecided: n.blankCount,
    checked,
    rate: n.madeCount > 0 ? Math.round((n.eatenCount / n.madeCount) * 100) : null,
  }
}

/** 통 칸 (판 사본이 없을 때 숫자로 만듦: 먹음 → 못 먹음 → 상해서 버림 → 안 정함 차례) */
export function cellsFromNumbers(n: ResultNumbers): BoxCell[] {
  const order: Array<[ContainerStatus, number]> = [
    ['EATEN', n.eatenCount],
    ['NOT_EATEN', n.notEatenCount],
    ['DISCARDED_SPOILED', n.safeDiscardCount],
    ['UNDECIDED', n.blankCount],
  ]
  const cells: BoxCell[] = []
  for (const [status, count] of order) {
    for (let i = 0; i < count; i += 1) cells.push({ key: cells.length + 1, status })
  }
  return cells
}

/** 판 사본 통과 결과 숫자가 같은지 (같으면 사본 칸 차례를 그대로 씀) */
export function sameCounts(containers: readonly SnapshotContainer[], n: ResultNumbers): boolean {
  const s = statsOf(containers)
  return s.made === n.madeCount && s.eaten === n.eatenCount && s.notEaten === n.notEatenCount && s.spoiled === n.safeDiscardCount
}

export type CheerMessageType = PrepSchema<'PlanResultResponse'>['cheerMessageType']

const CHEER_EATEN = (eaten: number) => `${eaten}통을 끝까지 먹었어요. 다음 판도 함께해요.`
const CHEER_NEXT_TRY = '이번 판은 0통이에요. 다음 판은 통 수를 같이 맞춰 봐요.'

/**
 * 응원 한 줄 (먹은 끼니 먼저, 효과 표현 0개, uiux 4-17). 종류는 서버 P20 cheerMessageType (D-40 enum)
 * - ALL_EATEN · EATEN_FIRST: "n통을 끝까지 먹었어요. 다음 판도 함께해요." (uiux 4-17 예시. 모두 먹음 전용 문구는 명세에 없음)
 * - NEXT_TRY: 먹은 통 0개 문구 / NO_CONTAINER_RECORD: 응원 없음(null, 화면은 통 기록 없음 안내만)
 */
export function cheerTextOf(type: CheerMessageType, eaten: number): string | null {
  switch (type) {
    case 'ALL_EATEN':
    case 'EATEN_FIRST':
      return CHEER_EATEN(eaten)
    case 'NEXT_TRY':
      return CHEER_NEXT_TRY
    case 'NO_CONTAINER_RECORD':
      return null
  }
}

export type StandardChange = PrepSchema<'ReflectionResponse'>['standardChange']
export type ReflectionAnswers = PrepSchema<'ReflectionAnswers'>

export interface StandardText {
  head: string
  num: string
  why: string
}

/** 기준 까닭 줄을 셀 바탕 (P20 numbers.madeCount · P17 이미 남긴 답에서 센 "양이 많아 남음" 통 수, 못 받았으면 null) */
export interface StandardBasis {
  madeCount: number
  tooMuchCount: number | null
}

/** P19 응답에서 정해짐·고쳐짐 (모양이 다르면 null) */
export function standardChangeOf(response: unknown): StandardChange | null {
  const v = response && typeof response === 'object' ? (response as { standardChange?: unknown }).standardChange : null
  return v === 'SET' || v === 'UPDATED' ? v : null
}

/** P17 이미 남긴 답에서 "양이 많아 남음" 통 수 (모두 같은 까닭도 서버가 통마다 펼쳐 남김, D-37). 답이 없으면 null */
export function tooMuchCountOf(answers: ReflectionAnswers | null | undefined): number | null {
  if (!answers) return null
  return answers.containerAnswers.filter((a) => a.answer === 'TOO_MUCH').length
}

/**
 * 나만의 기준 카드 글자 (uiux 4-17, UFR-PREP-340, 제품 검증 1차 M4 · m-6 · m-7)
 * - 제목: P19 standardChange가 SET(처음)이면 "정해졌어요", UPDATED(바뀜)면 "고쳐졌어요", 모르면 "나만의 기준"
 * - 모두 넘어감(규칙 5)
 *   - 첫 판(SET): "까닭을 남기지 않아 이번 판 n통을 다음 판 기준으로 둬요" (지난 기준이 없음)
 *   - 다음 판부터(UPDATED): "까닭을 남기지 않아 지난 기준 n통을 그대로 둬요" (바뀌지 않아 제목은 "나만의 기준")
 *   - 모름: "까닭을 남기지 않아 다음 판 기준을 n통으로 둬요" (둘 다 맞는 말)
 * - 까닭 줄은 통 수를 바꾼 까닭만 (서버 셈: 만든 통 − 양이 많아 남은 통, 모자랐음 + 설정 값). 상함 · 일정 · 질림 등은
 *   통 수를 바꾸지 않아 빼고, 하나도 없으면 "이번 판 결과로 n통이에요"
 */
export function standardTextOf(ps: PersonalStandard, change: StandardChange | null, basis?: StandardBasis): StandardText {
  const n = ps.nextContainerCount
  const num = `다음 판 ${n}통`
  const skipped = ps.changedReasons.includes('ALL_SKIPPED') || ps.ruleNo === 5
  if (skipped) {
    if (change === 'SET') return { head: '나만의 기준이 정해졌어요', num, why: `까닭을 남기지 않아 이번 판 ${n}통을 다음 판 기준으로 둬요` }
    if (change === 'UPDATED') return { head: '나만의 기준', num, why: `까닭을 남기지 않아 지난 기준 ${n}통을 그대로 둬요` }
    return { head: '나만의 기준', num, why: `까닭을 남기지 않아 다음 판 기준을 ${n}통으로 둬요` }
  }
  const head = change === 'SET' ? '나만의 기준이 정해졌어요' : change === 'UPDATED' ? '나만의 기준이 고쳐졌어요' : '나만의 기준'
  let why = `이번 판 결과로 ${n}통이에요`
  if (ps.changedReasons.includes('NOT_ENOUGH')) {
    why = basis ? `양이 모자랐다고 한 판 ${basis.madeCount}통 → ${n}통` : `양이 모자랐다고 한 판 → ${n}통`
  } else if (ps.changedReasons.includes('TOO_MUCH')) {
    const k = basis?.tooMuchCount ?? null
    why = k ? `양이 많아 남은 통 ${k}개 → ${n}통` : `양이 많아 남은 통 → ${n}통`
  }
  return { head, num, why }
}

/**
 * 다음 판까지 일수 범위 (prep yaml NextScheduleRequest "1 ~ 60, 설정 값, 기본 7").
 * 범위는 응답으로 받는 곳이 없어 계약 값 한 곳에만 둠. 기본 일수는 P20 nextSchedule.defaultDays,
 * 오늘 기준 최소는 P20 nextSchedule.minDays(D-45)를 씀. 이 범위 · 최소는 모두 "판 끝난 날부터" 센 서버 일수
 */
export const NEXT_SCHEDULE_DAYS: IntRange = { min: 1, max: 60 }

/**
 * 18 범위 글 (화면 일수, 오늘부터 셈)
 * - 최소 1 이상: "{최소}일부터 {최대}일 사이로 정해 주세요"
 * - 최소 0(오늘): "오늘부터 {최대}일 뒤 사이로 정해 주세요", 최대도 0이면 "오늘로만 정할 수 있어요"
 */
export function nextDaysErrorText(range: IntRange): string {
  if (range.min > 0) return `${range.min}일부터 ${range.max}일 사이로 정해 주세요`
  return range.max > 0 ? `오늘부터 ${range.max}일 뒤 사이로 정해 주세요` : '오늘로만 정할 수 있어요'
}

/** 틀리면 문구, 맞으면 null */
export function validateNextDays(days: number, range: IntRange = NEXT_SCHEDULE_DAYS): string | null {
  return Number.isInteger(days) && days >= range.min && days <= range.max ? null : nextDaysErrorText(range)
}

/** 판이 끝난 뒤 지난 날 수 = 오늘 − 판 끝난 날 (한국 날짜). 끝난 날을 모르거나 앞날이면 0 */
export function daysSinceEnd(endedDate: string | null, today: string): number {
  return endedDate ? Math.max(0, diffDays(endedDate, today)) : 0
}

/** 화면 일수(오늘부터) → 서버로 보낼 일수(판 끝난 날부터) = 화면 일수 + 지난 날 수 */
export function toServerDays(screenDays: number, elapsed: number): number {
  return screenDays + elapsed
}

/** 화면 일수 글자: 0이면 "오늘", 아니면 "n일 뒤" */
export function screenDaysText(screenDays: number): string {
  return screenDays === 0 ? '오늘' : `${screenDays}일 뒤`
}

/**
 * 18 다음 판 일수 (화면은 오늘부터 셈, 제품 검증 1차 M2 · m-3)
 * - 서버 규칙은 그대로: 일수 범위 1 ~ 60, 일수 ≥ P20 minDays(D-45), 예정일 = 판 끝난 날 + 일수, 처음 정한 일수 고정(D-44)
 * - 화면 숫자 n은 오늘부터 셈 → 서버로 보낼 일수 = n + 지난 날 수 (toServerDays)
 * - 화면 범위 = [서버 최소 − 지난 날 수 (0 아래면 0), 범위 최대 − 지난 날 수]. 0은 "오늘"
 * - 기본 일수(P20 defaultDays)도 화면 일수로 봄: "7일 뒤" = 오늘 + 7일. 02 뒤로 · 18 닫기도 이 값을 바꿔 보냄
 */
export interface NextDaysRule {
  /** 지난 날 수 (오늘 − 판 끝난 날) */
  elapsed: number
  /** 화면에서 고를 수 있는 가장 작은 일수 (0 = 오늘) */
  min: number
  /** 화면에서 고를 수 있는 가장 큰 일수 */
  max: number
  /** 처음 보일 화면 일수 = 이미 정한 일수(서버 값을 화면 값으로) 또는 기본 일수, 화면 범위 안으로 맞춤 */
  initial: number
  /** "쉬었다가 할래요"를 보임 (고를 수 있는 날이 하나라도 있을 때만) */
  canRest: boolean
  /** 정하지 않고 닫을 때 P22로 보낼 서버 일수. 기본 일수가 화면 범위 밖이면 null (P22 안 부르고 10으로) */
  dismissDays: number | null
}

export function nextDaysRuleOf(
  defaultDays: number,
  minDays: number | null,
  decidedDays: number | null = null,
  elapsed = 0,
  range: IntRange = NEXT_SCHEDULE_DAYS,
): NextDaysRule {
  const serverMin = Math.max(range.min, minDays ?? range.min)
  const min = Math.max(0, serverMin - elapsed)
  const max = range.max - elapsed
  const canRest = max >= min
  const wanted = decidedDays === null ? defaultDays : decidedDays - elapsed
  const initial = Math.max(min, Math.min(Math.max(wanted, min), max))
  const defaultFits = canRest && defaultDays >= min && defaultDays <= max
  return { elapsed, min, max, initial, canRest, dismissDays: defaultFits ? toServerDays(defaultDays, elapsed) : null }
}

/** P22 400 `OUT_OF_RANGE` + `context.minDays`(예정일이 지난 날, D-45)면 그 일수, 아니면 null */
export function minDaysFromError(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null
  const { code, context } = error as { code?: unknown; context?: unknown }
  if (code !== 'OUT_OF_RANGE' || !context || typeof context !== 'object') return null
  const v = (context as { minDays?: unknown }).minDays
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : null
}

/** 예정일 = 마친 날 + 일수 (P22 규칙) */
export function nextPlanDateOf(endedDate: string, days: number): string {
  return addDays(endedDate, days)
}

/** 판 결과 화면 단계 표시 ("3 / 3" 또는 빈칸이 없어 15를 건너뛴 "2 / 2") */
export function reviewStepText(screen: 15 | 16 | 17, steps: 2 | 3): string {
  const index = steps === 3 ? screen - 14 : screen - 15
  return `${index} / ${steps}`
}
