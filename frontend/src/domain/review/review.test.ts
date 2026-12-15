import { describe, expect, it } from 'vitest'
import { applyChange } from '@/domain/plan/planView'
import type { PlanSnapshot, SnapshotContainer } from '@/domain/plan/types'
import { normalizeHttpError } from '@/services/api/errors'
import { addDays } from '@/utils/kstDate'
import {
  blankFillBody,
  cellsFromNumbers,
  cheerTextOf,
  daysSinceEnd,
  minDaysFromError,
  NEXT_SCHEDULE_DAYS,
  nextDaysErrorText,
  nextDaysRuleOf,
  nextPlanDateOf,
  reflectionBody,
  hasReflectionAnswer,
  resultStatsOf,
  reviewListsOf,
  reviewStepText,
  screenDaysText,
  shownStatusOf,
  standardTextOf,
  toServerDays,
  tooMuchCountOf,
  validateNextDays,
  type ReflectionDraft,
} from './review'

const box = (containerId: number, status: SnapshotContainer['status']): SnapshotContainer =>
  ({ containerId, mealDayOrder: containerId, status, checkedDate: status === 'UNDECIDED' ? null : '2026-12-10', menu: null }) as SnapshotContainer

const emptyDraft: ReflectionDraft = { reasons: new Map(), same: false, sameReason: null, portion: null }
const numbers = (made: number, eaten: number, notEaten = 0, spoiled = 0, blank = 0) => ({
  madeCount: made,
  eatenCount: eaten,
  notEatenCount: notEaten,
  safeDiscardCount: spoiled,
  blankCount: blank,
})

describe('다음 판 일수 (18, 1 ~ 60일)', () => {
  it('경계: 1 · 60은 맞음, 0 · 61 · 소수는 빨강 문구', () => {
    expect(NEXT_SCHEDULE_DAYS).toEqual({ min: 1, max: 60 })
    expect(validateNextDays(1)).toBeNull()
    expect(validateNextDays(60)).toBeNull()
    expect(validateNextDays(0)).toBe('1일부터 60일 사이로 정해 주세요')
    expect(validateNextDays(61)).toBe('1일부터 60일 사이로 정해 주세요')
    expect(validateNextDays(7.5)).not.toBeNull()
  })
  it('예정일 = 마친 날 + 일수 (달 · 해 넘김)', () => {
    expect(nextPlanDateOf('2026-12-12', 7)).toBe('2026-12-19')
    expect(nextPlanDateOf('2026-12-31', 1)).toBe('2027-01-01')
    expect(nextPlanDateOf('2026-12-12', 60)).toBe('2027-02-10')
  })
})

describe('빈칸 메우기 (15, P18 요청)', () => {
  const lists = reviewListsOf([box(3, 'UNDECIDED'), box(1, 'EATEN'), box(2, 'UNDECIDED')])
  it('빈칸은 번호 차례', () => {
    expect(lists.blanks.map((b) => b.containerId)).toEqual([2, 3])
  })
  it('고른 것이 없으면 보내지 않음', () => {
    expect(blankFillBody(lists.blanks, new Map())).toBeNull()
  })
  it('모두 먹음 → allEaten 한 번', () => {
    expect(blankFillBody(lists.blanks, new Map([[2, 'EATEN'], [3, 'EATEN']]))).toEqual({ allEaten: true })
  })
  it('일부만 고르면 고른 통만 fills (안 고른 통은 안 정함으로 남음)', () => {
    expect(blankFillBody(lists.blanks, new Map([[3, 'DISCARDED_SPOILED']]))).toEqual({ fills: [{ containerId: 3, newStatus: 'DISCARDED_SPOILED' }] })
  })
  it('보낼 목록에 넣은 빈칸 메우기를 판 사본에 얹으면 안 정함 통만 바뀜', () => {
    const plan = { planId: 7, status: 'ENDED', mealDates: [], myMenus: [], containers: [box(1, 'EATEN'), box(2, 'UNDECIDED'), box(3, 'UNDECIDED')] } as unknown as PlanSnapshot
    const all = applyChange(plan, { kind: 'blankFill', planId: 7, body: { allEaten: true } })
    expect(all.containers.map((c) => c.status)).toEqual(['EATEN', 'EATEN', 'EATEN'])
    const some = applyChange(plan, { kind: 'blankFill', planId: 7, body: { fills: [{ containerId: 3, newStatus: 'NOT_EATEN' }] } })
    expect(some.containers.map((c) => c.status)).toEqual(['EATEN', 'UNDECIDED', 'NOT_EATEN'])
  })
})

describe('까닭과 양 (16, P19 요청)', () => {
  it('못 먹은 통마다 까닭, 안 고른 통은 SKIPPED', () => {
    const lists = reviewListsOf([box(1, 'NOT_EATEN'), box(2, 'NOT_EATEN'), box(3, 'DISCARDED_SPOILED')])
    const body = reflectionBody(lists, { ...emptyDraft, reasons: new Map([[1, 'BORED']]) })
    expect(body).toEqual({
      containerAnswers: [
        { containerId: 1, answer: 'BORED' },
        { containerId: 2, answer: 'SKIPPED' },
      ],
    })
  })
  it('모두 같은 까닭 (2통 이상) → sameReasonForAll', () => {
    const lists = reviewListsOf([box(1, 'NOT_EATEN'), box(2, 'NOT_EATEN')])
    expect(reflectionBody(lists, { ...emptyDraft, same: true, sameReason: 'SCHEDULE' })).toEqual({ sameReasonForAll: 'SCHEDULE' })
  })
  it('넘어가기 → 모두 SKIPPED (지난 기준 그대로)', () => {
    const lists = reviewListsOf([box(1, 'NOT_EATEN')])
    expect(reflectionBody(lists, { ...emptyDraft, reasons: new Map([[1, 'TOO_MUCH']]) }, true)?.containerAnswers).toEqual([
      { containerId: 1, answer: 'SKIPPED' },
    ])
  })
  it('모두 먹은 판은 양만 물음, 안 고르면 SKIPPED', () => {
    const lists = reviewListsOf([box(1, 'EATEN'), box(2, 'EATEN')])
    expect(lists.allEaten).toBe(true)
    expect(reflectionBody(lists, { ...emptyDraft, portion: 'NOT_ENOUGH' })?.portionAnswer).toBe('NOT_ENOUGH')
    expect(reflectionBody(lists, emptyDraft)).toEqual({ portionAnswer: 'SKIPPED' })
  })
  it('물을 통이 없는 판(빈칸만 남김 · 상해서 버림만)도 빈 요청을 보냄 (나만의 기준은 P19에서만 정해짐)', () => {
    expect(reflectionBody(reviewListsOf([box(1, 'UNDECIDED'), box(2, 'EATEN')]), emptyDraft)).toEqual({})
    expect(reflectionBody(reviewListsOf([box(1, 'DISCARDED_SPOILED')]), emptyDraft)).toEqual({})
    expect(reflectionBody(reviewListsOf([box(1, 'DISCARDED_SPOILED'), box(2, 'EATEN')]), emptyDraft, true)).toEqual({})
  })
  it('못 먹음에 "상함이 보임"을 고르면 줄 제목이 상해서 버림', () => {
    expect(shownStatusOf('NOT_EATEN', 'LOOKED_SPOILED')).toBe('DISCARDED_SPOILED')
    expect(shownStatusOf('NOT_EATEN', 'BORED')).toBe('NOT_EATEN')
  })
  it('까닭 "상함이 보임"을 판 사본에 얹으면 그 통은 상해서 버림', () => {
    const plan = { planId: 7, status: 'ENDED', mealDates: [], myMenus: [], containers: [box(1, 'NOT_EATEN'), box(2, 'NOT_EATEN')] } as unknown as PlanSnapshot
    const next = applyChange(plan, {
      kind: 'reflection',
      planId: 7,
      body: { containerAnswers: [{ containerId: 1, answer: 'LOOKED_SPOILED' }, { containerId: 2, answer: 'BORED' }], sameReasonForAll: null, portionAnswer: null },
    })
    expect(next.containers.map((c) => c.status)).toEqual(['DISCARDED_SPOILED', 'NOT_EATEN'])
  })
})

describe('판 결과 숫자 (17)', () => {
  it('완료율 = 먹은 통 ÷ 만든 통, 정수 % 반올림', () => {
    expect(resultStatsOf(numbers(3, 2, 1)).rate).toBe(67)
    expect(resultStatsOf(numbers(8, 1, 7)).rate).toBe(13)
    expect(resultStatsOf(numbers(5, 5)).rate).toBe(100)
    expect(resultStatsOf(numbers(5, 0, 5)).rate).toBe(0)
  })
  it('만든 통 0 (통 기록 없음)이면 완료율 없음', () => {
    expect(resultStatsOf(numbers(0, 0)).rate).toBeNull()
  })
  it('빈칸은 분모에만 듦', () => {
    const s = resultStatsOf(numbers(5, 2, 1, 0, 2))
    expect(s).toMatchObject({ made: 5, eaten: 2, undecided: 2, checked: 3, rate: 40 })
  })
  it('숫자로 칸 만들기: 먹음 → 못 먹음 → 버림 → 안 정함', () => {
    expect(cellsFromNumbers(numbers(4, 1, 1, 1, 1)).map((c) => c.status)).toEqual(['EATEN', 'NOT_EATEN', 'DISCARDED_SPOILED', 'UNDECIDED'])
  })
  it('응원 문구: 먹은 통 먼저, 0통도 탓하지 않음', () => {
    expect(cheerTextOf('EATEN_FIRST', 4)).toBe('4통을 끝까지 먹었어요. 다음 판도 함께해요.')
    expect(cheerTextOf('ALL_EATEN', 5)).toBe('5통을 끝까지 먹었어요. 다음 판도 함께해요.')
    expect(cheerTextOf('NEXT_TRY', 0)).toBe('이번 판은 0통이에요. 다음 판은 통 수를 같이 맞춰 봐요.')
    expect(cheerTextOf('NO_CONTAINER_RECORD', 0)).toBeNull()
  })
  it('나만의 기준: 모두 넘어감 — 첫 판(SET)은 이번 판 통 수, 다음 판부터(UPDATED)는 지난 기준 그대로 (M4)', () => {
    const skipped = { nextContainerCount: 4, ruleNo: 5, changedReasons: ['ALL_SKIPPED'] } as never
    expect(standardTextOf(skipped, 'SET').why).toBe('까닭을 남기지 않아 이번 판 4통을 다음 판 기준으로 둬요')
    expect(standardTextOf(skipped, 'SET').head).toBe('나만의 기준이 정해졌어요')
    expect(standardTextOf(skipped, 'UPDATED').why).toBe('까닭을 남기지 않아 지난 기준 4통을 그대로 둬요')
    // 그대로 둔 기준은 "고쳐졌어요"라 하지 않음
    expect(standardTextOf(skipped, 'UPDATED').head).toBe('나만의 기준')
    // 처음인지 모르면 둘 다 맞는 말
    expect(standardTextOf(skipped, null).why).toBe('까닭을 남기지 않아 다음 판 기준을 4통으로 둬요')
    expect(standardTextOf(skipped, null).why).not.toMatch(/지난 기준/)
  })
  it('나만의 기준 제목: 처음 SET "정해졌어요", 바뀜 UPDATED "고쳐졌어요", 모르면 "나만의 기준" (m-7)', () => {
    const ps = { nextContainerCount: 6, ruleNo: 3, changedReasons: ['NOT_ENOUGH'] } as never
    expect(standardTextOf(ps, 'SET').head).toBe('나만의 기준이 정해졌어요')
    expect(standardTextOf(ps, 'UPDATED').head).toBe('나만의 기준이 고쳐졌어요')
    expect(standardTextOf(ps, null).head).toBe('나만의 기준')
  })
  it('기준 까닭 줄: 통 수를 바꾼 까닭만 개수와 함께, 상함 · 일정 등은 빼기 (m-6)', () => {
    const tooMuch = { nextContainerCount: 5, ruleNo: 2, changedReasons: ['TOO_MUCH', 'LOOKED_SPOILED'] } as never
    expect(standardTextOf(tooMuch, 'SET', { madeCount: 6, tooMuchCount: 1 }).why).toBe('양이 많아 남은 통 1개 → 5통')
    expect(standardTextOf(tooMuch, 'SET', { madeCount: 6, tooMuchCount: 1 }).why).not.toMatch(/상함/)
    // 개수를 못 받았으면 개수 없이
    expect(standardTextOf(tooMuch, 'SET', { madeCount: 6, tooMuchCount: null }).why).toBe('양이 많아 남은 통 → 5통')
    const notEnough = { nextContainerCount: 6, ruleNo: 3, changedReasons: ['NOT_ENOUGH'] } as never
    expect(standardTextOf(notEnough, 'UPDATED', { madeCount: 5, tooMuchCount: null }).why).toBe('양이 모자랐다고 한 판 5통 → 6통')
    // 통 수를 바꾸지 않은 까닭(상함 · 일정)만 있으면 까닭 없이 이번 판 결과로
    const spoiledOnly = { nextContainerCount: 6, ruleNo: 2, changedReasons: ['LOOKED_SPOILED', 'SCHEDULE'] } as never
    expect(standardTextOf(spoiledOnly, 'SET', { madeCount: 6, tooMuchCount: 0 }).why).toBe('이번 판 결과로 6통이에요')
  })
  it('기준 까닭 줄: "양이 많아 남음" 개수는 P17 이미 남긴 답에서 셈 (모두 같은 까닭도 통마다 펼쳐 옴)', () => {
    expect(
      tooMuchCountOf({
        containerAnswers: [
          { containerId: 4, answer: 'TOO_MUCH' },
          { containerId: 5, answer: 'SCHEDULE' },
          { containerId: 6, answer: 'TOO_MUCH' },
        ],
        portionAnswer: null,
      } as never),
    ).toBe(2)
    expect(tooMuchCountOf(null)).toBeNull()
  })
  it('단계 표시: 15를 거치면 3단계, 건너뛰면 2단계', () => {
    expect(reviewStepText(15, 3)).toBe('1 / 3')
    expect(reviewStepText(17, 3)).toBe('3 / 3')
    expect(reviewStepText(16, 2)).toBe('1 / 2')
    expect(reviewStepText(17, 2)).toBe('2 / 2')
  })
})

describe('18 다음 판 일수: 화면은 오늘부터, 서버는 판 끝난 날부터 (D-44 · D-45 · M2)', () => {
  const D = 7
  const T = '2026-12-14'
  /** 서버 규칙 대조: 보낸 days가 1 ~ 60, minDays 이상, 예정일(끝난 날 + days) = 오늘 + 화면 n */
  const checkServer = (screenDays: number, elapsed: number, minDays: number) => {
    const days = toServerDays(screenDays, elapsed)
    const ended = addDays(T, -elapsed)
    expect(days).toBeGreaterThanOrEqual(NEXT_SCHEDULE_DAYS.min)
    expect(days).toBeLessThanOrEqual(NEXT_SCHEDULE_DAYS.max)
    expect(days).toBeGreaterThanOrEqual(minDays)
    expect(nextPlanDateOf(ended, days)).toBe(addDays(T, screenDays))
  }
  /** 화면 범위의 끝과 끝을 서버 규칙과 대조 */
  const checkEnds = (elapsed: number, minDays: number) => {
    const rule = nextDaysRuleOf(D, minDays, null, elapsed)
    if (!rule.canRest) return rule
    checkServer(rule.min, elapsed, minDays)
    checkServer(rule.max, elapsed, minDays)
    checkServer(rule.initial, elapsed, minDays)
    // 화면 범위 밖 한 칸은 서버도 받지 않음 (최소 − 1은 minDays 아래 · 최대 + 1은 60 넘음)
    if (rule.min > 0) expect(toServerDays(rule.min - 1, elapsed)).toBeLessThan(Math.max(1, minDays))
    expect(toServerDays(rule.max + 1, elapsed)).toBeGreaterThan(NEXT_SCHEDULE_DAYS.max)
    return rule
  }

  it('지난 날 수 = 오늘 − 판 끝난 날 (한국 날짜), 모르거나 앞날이면 0', () => {
    expect(daysSinceEnd(T, T)).toBe(0)
    expect(daysSinceEnd('2026-12-12', T)).toBe(2)
    expect(daysSinceEnd('2026-11-14', T)).toBe(30)
    expect(daysSinceEnd(null, T)).toBe(0)
    expect(daysSinceEnd('2026-12-15', T)).toBe(0)
  })
  it('지난 날 0 · minDays 1: 화면 1 ~ 60, 처음 7, 닫으면 서버 7', () => {
    expect(checkEnds(0, 1)).toEqual({ elapsed: 0, min: 1, max: 60, initial: 7, canRest: true, dismissDays: 7 })
  })
  it('지난 날 2 · minDays 2: 화면 0(오늘) ~ 58, 처음 7, 닫으면 서버 9', () => {
    expect(checkEnds(2, 2)).toEqual({ elapsed: 2, min: 0, max: 58, initial: 7, canRest: true, dismissDays: 9 })
  })
  it('지난 날 10 · minDays 10: 화면 0 ~ 50, 화면 10 → 서버 20 (옛 화면은 10이 오늘이었음)', () => {
    expect(checkEnds(10, 10)).toEqual({ elapsed: 10, min: 0, max: 50, initial: 7, canRest: true, dismissDays: 17 })
    expect(toServerDays(10, 10)).toBe(20)
  })
  it('지난 날 59 · minDays 59: 화면 0 ~ 1, 기본 7은 못 골라 처음 1, 닫으면 정하지 않음', () => {
    expect(checkEnds(59, 59)).toEqual({ elapsed: 59, min: 0, max: 1, initial: 1, canRest: true, dismissDays: null })
  })
  it('지난 날 60 · minDays 60: 오늘만 (화면 0 = 서버 60)', () => {
    expect(checkEnds(60, 60)).toEqual({ elapsed: 60, min: 0, max: 0, initial: 0, canRest: true, dismissDays: null })
  })
  it('지난 날 61 · minDays 61: 고를 날 없음 → 쉬었다가 숨김, 정하지 않음', () => {
    const rule = nextDaysRuleOf(D, 61, null, 61)
    expect(rule.canRest).toBe(false)
    expect(rule.dismissDays).toBeNull()
  })
  it('minDays 1 · 2 · 10을 지난 날 0 · 2와 엮어도 보낸 days는 늘 minDays 이상', () => {
    for (const [elapsed, minDays] of [
      [0, 1],
      [0, 2],
      [0, 10],
      [2, 1],
      [2, 2],
      [2, 10],
    ] as const) {
      const rule = checkEnds(elapsed, minDays)
      expect(rule.min).toBe(Math.max(0, minDays - elapsed))
      if (rule.dismissDays !== null) expect(rule.dismissDays).toBeGreaterThanOrEqual(minDays)
    }
    // minDays 10 · 지난 날 0: 기본 7은 범위 밖 → 처음 값 10, 닫으면 정하지 않음 (옛 D-45 규칙과 같음)
    expect(nextDaysRuleOf(D, 10, null, 0)).toEqual({ elapsed: 0, min: 10, max: 60, initial: 10, canRest: true, dismissDays: null })
  })
  it('기본 일수는 응답 값(defaultDays)을 씀: 기본 10 · 지난 날 2 → 닫으면 서버 12', () => {
    expect(nextDaysRuleOf(10, 2, null, 2).dismissDays).toBe(12)
  })
  it('이미 정한 일수(서버 값)는 화면 값으로 바꿔 처음 값에 씀 (D-44 처음 일수 고정)', () => {
    expect(nextDaysRuleOf(D, 2, 14, 2).initial).toBe(12)
    expect(nextDaysRuleOf(D, 9, 5, 2).initial).toBe(7)
  })
  it('minDays 없음(null · 옛 응답)은 범위 최소로 봄', () => {
    expect(nextDaysRuleOf(D, null)).toEqual({ elapsed: 0, min: 1, max: 60, initial: 7, canRest: true, dismissDays: 7 })
  })
  it('범위 글: 최소 1 이상 / 최소 0(오늘) / 오늘만', () => {
    expect(validateNextDays(7, { min: 8, max: 60 })).toBe('8일부터 60일 사이로 정해 주세요')
    expect(validateNextDays(8, { min: 8, max: 60 })).toBeNull()
    expect(nextDaysErrorText({ min: 0, max: 58 })).toBe('오늘부터 58일 뒤 사이로 정해 주세요')
    expect(nextDaysErrorText({ min: 0, max: 0 })).toBe('오늘로만 정할 수 있어요')
    expect(validateNextDays(-1, { min: 0, max: 58 })).toBe('오늘부터 58일 뒤 사이로 정해 주세요')
  })
  it('화면 일수 글자: 0은 "오늘"', () => {
    expect(screenDaysText(0)).toBe('오늘')
    expect(screenDaysText(1)).toBe('1일 뒤')
  })
})

describe('P22 거절에서 최소 일수 읽기 (D-45)', () => {
  it('400 OUT_OF_RANGE context.minDays → 그 값', () => {
    const e = normalizeHttpError(400, { code: 'OUT_OF_RANGE', message: '4일부터 정할 수 있어요', details: [], context: { minDays: 4 } })
    expect(minDaysFromError(e)).toBe(4)
  })
  it('범위 밖 400(context null) · 다른 코드 · 끊김은 null', () => {
    expect(minDaysFromError(normalizeHttpError(400, { code: 'OUT_OF_RANGE', message: '60일까지', details: [], context: null }))).toBeNull()
    expect(minDaysFromError(normalizeHttpError(409, { code: 'PLAN_IN_PROGRESS', message: 'x', details: [], context: { minDays: 4 } }))).toBeNull()
    expect(minDaysFromError(normalizeHttpError(500, null))).toBeNull()
    expect(minDaysFromError(new Error('x'))).toBeNull()
  })
})

describe('hasReflectionAnswer (review_complete 이벤트)', () => {
  it('하나라도 답하면 true, 모두 넘어감 · 빈 요청이면 false', () => {
    expect(hasReflectionAnswer({ portionAnswer: 'JUST_RIGHT' })).toBe(true)
    expect(hasReflectionAnswer({ sameReasonForAll: 'BORED' })).toBe(true)
    expect(hasReflectionAnswer({ containerAnswers: [{ containerId: 1, answer: 'SKIPPED' }, { containerId: 2, answer: 'BORED' }] })).toBe(true)
    expect(hasReflectionAnswer({ containerAnswers: [{ containerId: 1, answer: 'SKIPPED' }] })).toBe(false)
    expect(hasReflectionAnswer({ portionAnswer: 'SKIPPED' })).toBe(false)
    expect(hasReflectionAnswer({})).toBe(false)
  })
})
