import { describe, expect, it } from 'vitest'
import { FIRST_PLAN_DEFAULTS, GUIDE_RULE_LOAD_FAILED, MY_MENU_NAME_RANGE } from '@/config/planDefaults'
import { addDays } from '@/utils/kstDate'
import { rangeErrorText, validateContainerCount } from './containerCount'
import {
  asContainerMenu,
  calendarModel,
  calendarQueryRange,
  clipMenuName,
  defaultMealDates,
  groupByMenu,
  guideOf,
  keepPickableDays,
  mealDayOrderOf,
  numberRangeText,
  storageLinesView,
  toggleMealDay,
  validateMealDays,
  validateMenuName,
  type CommonStorageGuide,
} from './planDraft'

const DAYS = FIRST_PLAN_DEFAULTS.ranges.mealDays
const BOXES = FIRST_PLAN_DEFAULTS.ranges.containerCount
// 2026-12-12 (토)
const TODAY = '2026-12-12'
const days = (n: number, from = addDays(TODAY, 1)) => Array.from({ length: n }, (_, i) => addDays(from, i))

describe('02 먹을 날 (1 ~ 14일)', () => {
  it('기본은 내일부터 7일', () => {
    const d = defaultMealDates(TODAY, FIRST_PLAN_DEFAULTS.defaultDayCount, FIRST_PLAN_DEFAULTS.defaultFirstDayOffset)
    expect(d).toHaveLength(7)
    expect(d[0]).toBe('2026-12-13')
    expect(d[6]).toBe('2026-12-19')
  })

  it.each([
    [0, '먹을 날을 하루 이상 골라 주세요'],
    [1, null],
    [14, null],
    [15, '먹을 날은 최대 14일이에요'],
  ])('%i일 → %s', (n, msg) => {
    expect(validateMealDays(days(n), DAYS)).toBe(msg)
  })

  it('누르면 고름 ↔ 뺌, 차례대로 정렬', () => {
    const r = toggleMealDay(['2026-12-15'], '2026-12-13', DAYS)
    expect(r).toEqual({ days: ['2026-12-13', '2026-12-15'], error: null })
    expect(toggleMealDay(r.days, '2026-12-15', DAYS).days).toEqual(['2026-12-13'])
  })

  it('14일 고른 뒤 15일째는 고르지 않고 문구', () => {
    const full = days(14)
    const r = toggleMealDay(full, addDays(TODAY, 20), DAYS)
    expect(r.days).toEqual(full)
    expect(r.error).toBe('먹을 날은 최대 14일이에요')
  })

  it('마지막 하루를 빼면 0일 (막지 않고 다음 단추에서 알림)', () => {
    const r = toggleMealDay(['2026-12-13'], '2026-12-13', DAYS)
    expect(r).toEqual({ days: [], error: null })
  })

  it('둘러보던 값에서 지난 날 · 겹친 날을 뺌', () => {
    expect(keepPickableDays(['2026-12-11', '2026-12-14', '2026-12-12', '2026-12-14'], TODAY)).toEqual([
      '2026-12-12',
      '2026-12-14',
    ])
  })
})

describe('02 달력 칸', () => {
  it('첫 판 전: 오늘이 든 주부터, 오늘 앞은 빈칸, 오늘 + 27일까지 고르기', () => {
    const m = calendarModel(TODAY, null, [], 27)
    expect(m.cells[0]).toEqual({ date: '2026-12-06', kind: 'blank' })
    expect(m.cells.find((c) => c.date === TODAY)?.kind).toBe('pick')
    expect(m.cells.find((c) => c.date === addDays(TODAY, 27))?.kind).toBe('pick')
    expect(m.cells.find((c) => c.date === addDays(TODAY, 28))?.kind).toBe('blank')
    expect(m.cells.length % 7).toBe(0)
    expect(m.monthLabel).toBe('12월 · 1월')
    expect(m.hasRecord).toBe(false)
  })

  it('첫 판 시작한 주부터: 기록 있는 지난 날은 기록 보기, 없는 날은 흐림', () => {
    const m = calendarModel(TODAY, '2026-12-08', ['2026-12-09'], 27)
    expect(m.cells[0].date).toBe('2026-12-06')
    expect(m.cells.find((c) => c.date === '2026-12-07')?.kind).toBe('blank')
    expect(m.cells.find((c) => c.date === '2026-12-08')?.kind).toBe('empty-past')
    expect(m.cells.find((c) => c.date === '2026-12-09')?.kind).toBe('record')
    expect(m.hasRecord).toBe(true)
  })

  it('P04 물을 기간은 달력 끝부터 거꾸로 최대 182일', () => {
    expect(calendarQueryRange(TODAY, 27, 182)).toEqual({ from: addDays(TODAY, 27 - 181), to: addDays(TODAY, 27) })
  })
})

describe('03 통 수 안내 (규칙 1 ~ 5)', () => {
  it('가입 전 = 규칙 1, 고른 날 수', () => {
    expect(guideOf(null, false, 5, BOXES, GUIDE_RULE_LOAD_FAILED)).toEqual({
      ruleNo: 1,
      suggested: 5,
      text: '첫 판이라 고른 날 수만큼 안내해요.',
      good: false,
    })
  })

  it('읽지 못함 = 규칙 4 (화면이 고름)', () => {
    const g = guideOf(null, true, 6, BOXES, GUIDE_RULE_LOAD_FAILED)
    expect(g.ruleNo).toBe(GUIDE_RULE_LOAD_FAILED)
    expect(g.suggested).toBe(6)
    expect(g.text).toBe('지난 판 결과를 불러오지 못해 고른 날 수만큼 안내해요.')
  })

  it('규칙 2 · 3 · 5 문구와 연한 라임', () => {
    // 규칙 2: 기준 통 수를 "먹은 수"로 말하지 않음 (제품 검증 1차 M5 · M-1, 6통 만들어 4통 먹고 기준 5통인 사람)
    const two = guideOf({ guideRuleNo: 2, baseContainerCount: 5 }, false, 7, BOXES, 4)
    expect(two.text).toBe('나만의 기준은 5통이에요. 이번엔 5통 어때요?')
    expect(two.text).not.toMatch(/먹었어요/)
    expect(guideOf({ guideRuleNo: 3, baseContainerCount: 6 }, false, 7, BOXES, 4).text).toBe(
      '지난번 양이 모자랐다고 했어요. 이번엔 6통 어때요?',
    )
    const five = guideOf({ guideRuleNo: 5, baseContainerCount: 5 }, false, 7, BOXES, 4)
    expect(five).toEqual({ ruleNo: 5, suggested: 5, text: '지난 기준 5통을 그대로 안내해요.', good: true })
    // 어느 규칙도 기준 통 수를 먹은 통 수처럼 말하지 않음
    for (const ruleNo of [2, 3, 5] as const) {
      expect(guideOf({ guideRuleNo: ruleNo, baseContainerCount: 5 }, false, 7, BOXES, 4).text).not.toMatch(/먹었/)
    }
  })

  it('기준 통 수가 비어 오면 규칙 4, 범위 밖 기준은 범위 안으로', () => {
    expect(guideOf({ guideRuleNo: 2, baseContainerCount: null }, false, 3, BOXES, 4).ruleNo).toBe(4)
    expect(guideOf({ guideRuleNo: 2, baseContainerCount: 40 }, false, 3, BOXES, 4).suggested).toBe(28)
  })
})

describe('03 · 08 통 수 (1 ~ 28통)', () => {
  it.each([
    [0, rangeErrorText(BOXES)],
    [1, null],
    [28, null],
    [29, rangeErrorText(BOXES)],
    [2.5, rangeErrorText(BOXES)],
  ])('%s통 → %s', (n, msg) => {
    expect(validateContainerCount(n, BOXES, 0)).toBe(msg)
  })
})

describe('08 만든 통', () => {
  it('먹을 날 수를 넘는 통은 마지막 먹을 날', () => {
    expect([1, 2, 3, 4, 5, 6].map((id) => mealDayOrderOf(id, 4))).toEqual([1, 2, 3, 4, 4, 4])
  })

  it('통 번호 묶음 글자: 세 개 이상 이어지면 물결', () => {
    expect(numberRangeText([1, 2, 3, 5])).toBe('1 ~ 3 · 5')
    expect(numberRangeText([3, 1])).toBe('1 · 3')
    expect(numberRangeText([2, 4, 5])).toBe('2 · 4 · 5')
    expect(numberRangeText([6, 5, 4, 3, 2, 1])).toBe('1 ~ 6')
  })

  it('같은 메뉴 통 묶음 (메뉴 없는 통은 한 묶음)', () => {
    const jeyuk = asContainerMenu({ myMenuId: 77, name: '엄마표 제육' })
    const g = groupByMenu(
      [
        { containerId: 3, menu: jeyuk },
        { containerId: 1, menu: jeyuk },
        { containerId: 2, menu: null },
        { containerId: 4 },
      ],
      '메뉴 안 붙임',
    )
    expect(g.map((x) => [x.name, x.ids])).toEqual([
      ['엄마표 제육', [1, 3]],
      ['메뉴 안 붙임', [2, 4]],
    ])
  })
})

describe('09 내 메뉴 이름 (앞뒤 빈칸 뺀 1 ~ 20자)', () => {
  it.each([
    ['', '메뉴 이름을 한 글자 이상 적어 주세요'],
    ['   ', '메뉴 이름을 한 글자 이상 적어 주세요'],
    ['밥', null],
    ['가'.repeat(20), null],
    [`  ${'가'.repeat(20)}  `, null],
    ['가'.repeat(21), '20자까지 적을 수 있어요'],
  ])('"%s" → %s', (name, msg) => {
    expect(validateMenuName(name, MY_MENU_NAME_RANGE)).toBe(msg)
  })

  it('21자째는 더 써지지 않음 (그림 글자도 한 글자)', () => {
    expect(clipMenuName('가'.repeat(21), MY_MENU_NAME_RANGE)).toEqual({ value: '가'.repeat(20), cut: true })
    expect(clipMenuName('🍱'.repeat(20), MY_MENU_NAME_RANGE)).toEqual({ value: '🍱'.repeat(20), cut: false })
  })
})

describe('08 · 14 공통 보관 안내', () => {
  const src = (name: string, publishedOn: string) => ({ name, url: 'https://example.org', publishedOn, checkedOn: '2026-12-12' })

  it('확인된 줄만 보이고, 빠진 줄은 "확인 안 됨" 한 줄, 같은 출처는 한 번', () => {
    const guide: CommonStorageGuide = {
      lines: [
        { lineNo: 2, guide: { status: 'VERIFIED', text: '둘째 줄', source: src('가 자료', '2010-08-25') } },
        { lineNo: 1, guide: { status: 'VERIFIED', text: '첫째 줄', source: src('가 자료', '2010-08-25') } },
        { lineNo: 3, guide: { status: 'UNVERIFIED', text: null, source: null } },
      ],
      contentVersion: 'v',
    } as CommonStorageGuide
    const v = storageLinesView(guide)
    expect(v.lines.map((l) => l.text)).toEqual(['첫째 줄', '둘째 줄'])
    expect(v.hasUnverified).toBe(true)
    expect(v.sources).toHaveLength(1)
    expect(v.sources[0].lineNos).toEqual([1, 2])
  })

  it('줄마다 출처가 다르면 출처를 나눔, 날짜가 빠진 줄은 숨김', () => {
    const guide = {
      lines: [
        { lineNo: 1, guide: { status: 'VERIFIED', text: '가', source: src('가 자료', '2010-08-25') } },
        { lineNo: 2, guide: { status: 'VERIFIED', text: '나', source: { ...src('가 자료', '2010-08-25'), checkedOn: '' } } },
        { lineNo: 3, guide: { status: 'VERIFIED', text: '다', source: src('나 자료', '2022-07-07') } },
      ],
      contentVersion: 'v',
    } as CommonStorageGuide
    const v = storageLinesView(guide)
    expect(v.lines.map((l) => l.lineNo)).toEqual([1, 3])
    expect(v.hasUnverified).toBe(true)
    expect(v.sources.map((s) => s.lineNos)).toEqual([[1], [3]])
  })
})
