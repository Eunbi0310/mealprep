import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { pickContainersPlan } from '@/hooks/usePlanCreation'
import { hasLoginSession } from '@/services/auth/login'
import { clearSession, resetTokenSessionForTest, setSessionFromResponse } from '@/services/auth/tokenSession'
import {
  clearPlanDraftData,
  loadContainersForm,
  loadPlanDraft,
  loadStartedPlan,
  saveContainersForm,
  savePlanDraft,
  saveStartedPlan,
  type StartedPlan,
} from '@/services/device/planDraft'
import { asContainerMenu } from './planDraft'
import { applyChange, overlayToday } from './planView'
import type { PendingChange, PlanSnapshot, SnapshotContainer, TodayResponse } from './types'

const DAYS = ['2026-12-13', '2026-12-14', '2026-12-15']

function snapshot(containers: SnapshotContainer[], status: PlanSnapshot['status'] = 'BEFORE_RECORD'): PlanSnapshot {
  return { planId: 1043, status, mealDates: DAYS, containers, myMenus: [{ myMenuId: 77, name: '엄마표 제육' }] }
}

function today(p: PlanSnapshot | null, status: TodayResponse['status']): TodayResponse {
  return { status, planId: p?.planId ?? null, plan: p, returnContainers: [], appNotices: [] } as TodayResponse
}

const boxes: SnapshotContainer[] = [1, 2, 3, 4].map((id) => ({
  containerId: id,
  mealDayOrder: Math.min(id, 3),
  status: 'UNDECIDED',
  checkedDate: null, challengePhotoId: null,
  menu: id === 1 ? asContainerMenu({ myMenuId: 77, name: '엄마표 제육' }) : null,
}))

const record: PendingChange = {
  kind: 'recordContainers',
  planId: 1043,
  body: { containerCount: 4, containers: boxes.map((b) => ({ containerId: b.containerId, mealDayOrder: b.mealDayOrder, menu: null })) },
  containers: boxes,
}

const started: StartedPlan = {
  sub: 'tester-a',
  planId: 1043,
  mealDates: DAYS,
  suggestedContainerCount: 3,
  confirmedContainerCount: 4,
}

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.__runtime_config__ = {
    PREP_HOST: 'http://prep.test',
    RECIPE_HOST: 'http://recipe.test',
    AUTH_MODE: 'dev',
    DEV_USER_SUB: 'tester-a',
    APP_VERSION: '0.1.0',
  }
})

afterEach(() => {
  window.localStorage.clear()
})

describe('08 만든 통 기록이 보낼 목록에 있을 때 화면 값', () => {
  it('통 기록 전 판에 통을 채우고 진행 중으로', () => {
    const p = applyChange(snapshot([]), record)
    expect(p.status).toBe('IN_PROGRESS')
    expect(p.containers.map((c) => c.containerId)).toEqual([1, 2, 3, 4])
  })

  it('이미 통이 있는 판은 바꾸지 않음 (서버 값이 먼저)', () => {
    const p = snapshot(boxes.slice(0, 2), 'IN_PROGRESS')
    expect(applyChange(p, record)).toBe(p)
  })

  it('10 오늘: 통 기록 전(BEFORE_RECORD) → 진행 중, 오늘의 통이 생김', () => {
    const t = overlayToday(today(snapshot([]), 'BEFORE_RECORD'), [record])
    expect(t.status).toBe('IN_PROGRESS')
    expect(t.plan?.containers).toHaveLength(4)
  })
})

describe('08에서 쓸 판 고르기', () => {
  it('서버가 통 기록 전 판을 주면 그 판 (03 확정 통 수를 안내로)', () => {
    const s = pickContainersPlan(today(snapshot([]), 'BEFORE_RECORD'), started, false)
    expect(s).toEqual({
      kind: 'ready',
      plan: { planId: 1043, mealDates: DAYS, suggestedCount: 4, myMenus: [{ myMenuId: 77, name: '엄마표 제육' }], challengeBound: null },
    })
  })

  it('판이 챌린지에 묶였는지(challengeBound)를 09 안내 글용으로 넘김 (D-85)', () => {
    const bound = { ...today(snapshot([]), 'BEFORE_RECORD'), challengeBound: true }
    const free = { ...today(snapshot([]), 'BEFORE_RECORD'), challengeBound: false }
    const get = (t: typeof bound) => {
      const s = pickContainersPlan(t, started, false)
      return s.kind === 'ready' ? s.plan.challengeBound : 'x'
    }
    expect(get(bound)).toBe(true)
    expect(get(free)).toBe(false)
    expect(pickContainersPlan(null, started, false)).toMatchObject({ plan: { challengeBound: null } })
  })

  it('그림 열쇠: 통 메뉴 모양으로 바꿀 때 따라가고, 옛 기기 저장분(열쇠 없음)은 null', () => {
    expect(asContainerMenu({ myMenuId: 5, name: '카레', imageKey: 'f-curry' })?.imageKey).toBe('f-curry')
    expect(asContainerMenu({ myMenuId: 5, name: '카레' })?.imageKey).toBeNull()
    expect(asContainerMenu(null)).toBeNull()
  })

  it('기기 기록이 없으면 안내는 먹을 날 수', () => {
    const s = pickContainersPlan(today(snapshot([]), 'BEFORE_RECORD'), null, false)
    expect(s.kind === 'ready' && s.plan.suggestedCount).toBe(3)
  })

  it('서버가 아직 다른 판을 보여도 방금 시작한 판으로 (P06 바로 뒤)', () => {
    const other = { ...snapshot(boxes, 'IN_PROGRESS'), planId: 1042 }
    const s = pickContainersPlan(today(other, 'IN_PROGRESS'), started, false)
    expect(s.kind === 'ready' && s.plan.planId).toBe(1043)
  })

  it('이미 통을 기록한 판이면 recorded, 판이 없으면 none, 불러오는 중이면 loading', () => {
    expect(pickContainersPlan(today(snapshot(boxes, 'IN_PROGRESS'), 'IN_PROGRESS'), started, false).kind).toBe('recorded')
    expect(pickContainersPlan(today(null, 'NO_PLAN'), null, false).kind).toBe('none')
    expect(pickContainersPlan(null, null, true).kind).toBe('loading')
  })
})

describe('기기에 두는 둘러본 값', () => {
  it('고른 날 · 통 수 · 적던 통 칸을 저장하고, 로그아웃 · 탈퇴 때 한 번에 지움', () => {
    savePlanDraft({ mealDates: DAYS, containerCount: 5 })
    saveStartedPlan(started)
    saveContainersForm({ planId: 1043, count: 4, menus: [{ myMenuId: 77, name: '엄마표 제육' }, null], myMenus: [] })
    expect(loadPlanDraft()).toEqual({ mealDates: DAYS, containerCount: 5 })
    expect(loadStartedPlan('tester-a')?.planId).toBe(1043)
    expect(loadStartedPlan('someone-else')).toBeNull()
    expect(loadContainersForm(1043)?.count).toBe(4)
    expect(loadContainersForm(9999)).toBeNull()
    clearPlanDraftData()
    expect(loadPlanDraft()).toBeNull()
    expect(loadStartedPlan('tester-a')).toBeNull()
    expect(loadContainersForm(1043)).toBeNull()
  })

  it('깨진 값은 없는 것으로', () => {
    window.localStorage.setItem('mealprep.planDraft', '{"mealDates":"x"')
    expect(loadPlanDraft()).toBeNull()
  })
})

describe('로그인 상태 (v1.1 토큰 세션)', () => {
  afterEach(() => resetTokenSessionForTest())

  it('가입 전에는 로그인 없음, 토큰을 받으면 로그인, 지우면 다시 없음', () => {
    expect(hasLoginSession()).toBe(false)
    setSessionFromResponse({
      accessToken: 'a.e30.c',
      tokenType: 'Bearer',
      expiresIn: 1800,
      account: { accountType: 'TRIAL', loginId: null, nickname: null },
    })
    expect(hasLoginSession()).toBe(true)
    clearSession()
    expect(hasLoginSession()).toBe(false)
  })
})
