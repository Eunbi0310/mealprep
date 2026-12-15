import { describe, expect, it } from 'vitest'
import { GUIDE_STEPS } from '@/config/guide'
import { PATHS } from '@/router/screens'
import { allDone, completeStep, currentStep, EMPTY_GUIDE_STATE, isRectVisible, parseGuideState, placeBubble, resetGuide, skipAll, stepNumber } from './guide'

describe('따라하기 단계', () => {
  it('실제 쓰는 순서: 먹을 날 → 통 수 → 만든 통 기록 → 먹음 → 돌아보기', () => {
    expect(GUIDE_STEPS.map((s) => s.path)).toEqual([PATHS.planDays, PATHS.planCount, PATHS.containers, PATHS.today, PATHS.history])
  })

  it('화면에 처음 들어오면 그 화면 단계가 나오고, 단계 없는 화면은 null', () => {
    expect(currentStep(PATHS.today, EMPTY_GUIDE_STATE)?.id).toBe('eat')
    expect(currentStep(PATHS.me, EMPTY_GUIDE_STATE)).toBeNull()
    expect(currentStep(PATHS.start, EMPTY_GUIDE_STATE)).toBeNull()
  })

  it('끝낸 단계는 다시 안 나오고 다른 단계는 그대로', () => {
    const s = completeStep(EMPTY_GUIDE_STATE, 'eat')
    expect(currentStep(PATHS.today, s)).toBeNull()
    expect(currentStep(PATHS.planDays, s)?.id).toBe('days')
    expect(completeStep(s, 'eat')).toBe(s)
  })

  it('건너뛰기는 남은 단계 모두 안 나옴, 다시 시작하면 처음 상태', () => {
    const s = skipAll(EMPTY_GUIDE_STATE)
    for (const step of GUIDE_STEPS) expect(currentStep(step.path, s)).toBeNull()
    expect(allDone(s)).toBe(true)
    expect(currentStep(PATHS.planDays, resetGuide())?.id).toBe('days')
  })

  it('모든 단계를 끝내면 allDone', () => {
    const done = GUIDE_STEPS.reduce((st, step) => completeStep(st, step.id), EMPTY_GUIDE_STATE)
    expect(allDone(done)).toBe(true)
    expect(allDone(EMPTY_GUIDE_STATE)).toBe(false)
  })

  it('몇 번째 단계인지와 마지막 여부', () => {
    expect(stepNumber(GUIDE_STEPS[0])).toMatchObject({ index: 1, total: 5, isLast: false })
    expect(stepNumber(GUIDE_STEPS[0]).next?.id).toBe('count')
    expect(stepNumber(GUIDE_STEPS[4])).toMatchObject({ index: 5, isLast: true, next: null })
  })
})

describe('기기에 적힌 상태 읽기', () => {
  it('깨진 글 · 모르는 단계 · 엉뚱한 모양은 처음 상태 또는 걸러서 읽음', () => {
    expect(parseGuideState(null)).toEqual(EMPTY_GUIDE_STATE)
    expect(parseGuideState('{깨짐')).toEqual(EMPTY_GUIDE_STATE)
    expect(parseGuideState('null')).toEqual(EMPTY_GUIDE_STATE)
    expect(parseGuideState('{"done":["eat","nope",3,"eat"],"skipped":"yes"}')).toEqual({ done: ['eat'], skipped: false })
    expect(parseGuideState('{"done":["days"],"skipped":true}')).toEqual({ done: ['days'], skipped: true })
  })
})

describe('말풍선 자리 (밝힌 곳을 가리지 않음)', () => {
  const target = { top: 300, left: 20, width: 300, height: 60 }
  it('아래에 자리가 있으면 아래', () => {
    expect(placeBubble(target, 140, 800, 12, 56, 96)).toEqual({ top: 372, side: 'below' })
  })
  it('아래가 모자라면 위', () => {
    const p = placeBubble({ ...target, top: 640 }, 140, 800, 12, 56, 96)
    expect(p.side).toBe('above')
    expect(p.top + 140 + 12).toBe(640)
  })
  it('위를 먼저 원하면 위에 자리가 있을 때 위 (아래에 이어지는 눌러야 할 곳을 가리지 않으려고)', () => {
    expect(placeBubble(target, 140, 800, 12, 56, 96, 'above').side).toBe('above')
    expect(placeBubble({ ...target, top: 60 }, 140, 800, 12, 56, 96, 'above').side).toBe('below')
  })
  it('위아래 모두 모자라면 화면 위쪽, 밝힌 곳이 없어도 위쪽', () => {
    expect(placeBubble({ top: 100, left: 0, width: 300, height: 500 }, 300, 700, 12, 56, 96).side).toBe('top')
    expect(placeBubble(null, 140, 800, 12, 56, 96).side).toBe('top')
  })
  it('화면 밖에 있는 곳은 보이지 않음으로 판정', () => {
    expect(isRectVisible({ top: 900, left: 0, width: 10, height: 10 }, 800, 390)).toBe(false)
    expect(isRectVisible({ top: 100, left: 0, width: 10, height: 10 }, 800, 390)).toBe(true)
    expect(isRectVisible({ top: 100, left: 0, width: 0, height: 0 }, 800, 390)).toBe(false)
  })
})
