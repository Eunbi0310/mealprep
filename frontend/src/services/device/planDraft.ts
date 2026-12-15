/**
 * 판 짜기 기기 값 (localStorage, 작은 JSON)
 * - 둘러본 값(draft): 가입 전에도 먹을 날 · 통 수를 기기에만 둠 (외부 시퀀스 01, UFR-PREP-010). 판 시작에 성공하면 지움
 * - 시작한 판(started): P06 성공 직후 그 판의 먹을 날 · 안내 · 확정 통 수. 08이 서버 P01 값보다 먼저 씀 (기기 먼저)
 * - 만든 통 적는 중(containersForm): 08에서 고치는 값. 09에 다녀오거나 새로 고쳐도 남음. 기록하면 지움
 * - 저장을 못 하는 기기(사생활 보호 창 등)는 메모리 값으로만 이어 감
 */
import type { MyMenuSummary } from '@/domain/plan/types'

const KEY_PREFIX = 'mealprep.'
const DRAFT_KEY = `${KEY_PREFIX}planDraft`
const STARTED_KEY = `${KEY_PREFIX}startedPlan`
const FORM_KEY = `${KEY_PREFIX}containersForm`

const memory = new Map<string, string>()

function read<T>(key: string): T | null {
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(key)
  } catch {
    raw = memory.get(key) ?? null
  }
  if (raw === null) raw = memory.get(key) ?? null
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function write(key: string, value: unknown): void {
  const raw = JSON.stringify(value)
  memory.set(key, raw)
  try {
    window.localStorage.setItem(key, raw)
  } catch {
    // 저장 공간이 없으면 메모리 값으로 이어 감
  }
}

function remove(key: string): void {
  memory.delete(key)
  try {
    window.localStorage.removeItem(key)
  } catch {
    // 지우지 못해도 다음 판 시작 때 덮어씀
  }
}

/* ---------------------------------------------------------------- 둘러본 값 */

export interface PlanDraft {
  mealDates: string[]
  /** 03에서 사용자가 맞춘 통 수 (안 맞췄으면 null → 안내 통 수) */
  containerCount: number | null
}

export function loadPlanDraft(): PlanDraft | null {
  const d = read<PlanDraft>(DRAFT_KEY)
  return d && Array.isArray(d.mealDates) ? d : null
}

export function savePlanDraft(draft: PlanDraft): void {
  write(DRAFT_KEY, draft)
}

export function clearPlanDraft(): void {
  remove(DRAFT_KEY)
}

/* ---------------------------------------------------------------- 시작한 판 */

export interface StartedPlan {
  sub: string
  planId: number
  mealDates: string[]
  suggestedContainerCount: number
  confirmedContainerCount: number
}

export function loadStartedPlan(sub: string | null): StartedPlan | null {
  const s = read<StartedPlan>(STARTED_KEY)
  return s && sub && s.sub === sub ? s : null
}

export function saveStartedPlan(plan: StartedPlan): void {
  write(STARTED_KEY, plan)
}

export function clearStartedPlan(): void {
  remove(STARTED_KEY)
}

/* ---------------------------------------------------------------- 08 적는 중 */

/** 통 칸에 붙인 메뉴 (v1.0은 내 메뉴만, D-29) */
export interface MenuChoice {
  myMenuId: number
  name: string
  /** 고른 그림 열쇠 (옛 기기 저장분은 없음 = null, G-4) */
  imageKey?: string | null
}

export interface ContainersForm {
  planId: number
  count: number
  /** 통 번호 - 1 자리의 메뉴 (없으면 null) */
  menus: Array<MenuChoice | null>
  /** 이 판에 적은 내 메뉴 (P07 응답) */
  myMenus: MyMenuSummary[]
}

export function loadContainersForm(planId: number): ContainersForm | null {
  const f = read<ContainersForm>(FORM_KEY)
  return f && f.planId === planId ? f : null
}

export function saveContainersForm(form: ContainersForm): void {
  write(FORM_KEY, form)
}

export function clearContainersForm(): void {
  remove(FORM_KEY)
}

/** 판 짜기 기기 값 모두 지움 (탈퇴 · 로그아웃 뒤) */
export function clearPlanDraftData(): void {
  clearPlanDraft()
  clearStartedPlan()
  clearContainersForm()
}
