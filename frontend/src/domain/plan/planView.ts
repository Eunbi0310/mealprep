/**
 * 판 사본 셈 (순수 함수, 화면끼리 같은 숫자를 쓰도록 여기서만 셈)
 * - 기기 먼저 반영: 서버에서 받은 사본(P01 `plan`) 위에 아직 못 보낸 바뀜(보낼 목록)을 차례대로 얹어 화면 값을 만듦
 * - 판 끝 판정의 주인은 서버. 화면은 표시·입구(판 돌아보기 단추)만 셈 (HL 6.1.3 4번)
 */
import { kstDateOf } from '@/utils/kstDate'
import type {
  ContainerStatus,
  PendingChange,
  PlanSnapshot,
  Progress,
  SnapshotContainer,
  TodayResponse,
} from './types'

export interface PlanStats {
  /** 만든 통 (소비 완료율의 분모) */
  made: number
  eaten: number
  notEaten: number
  spoiled: number
  /** 안 정함 = 남은 통 */
  undecided: number
  /** 정한 통 (먹음 + 못 먹음 + 상해서 버림) */
  checked: number
  /** 완료율 % (먹은 통 ÷ 만든 통, 소수 첫째 자리에서 반올림, NFR-C4). 만든 통 0이면 null */
  rate: number | null
}

export function statsOf(containers: readonly SnapshotContainer[]): PlanStats {
  const s: PlanStats = { made: containers.length, eaten: 0, notEaten: 0, spoiled: 0, undecided: 0, checked: 0, rate: null }
  for (const c of containers) {
    if (c.status === 'EATEN') s.eaten += 1
    else if (c.status === 'NOT_EATEN') s.notEaten += 1
    else if (c.status === 'DISCARDED_SPOILED') s.spoiled += 1
    else s.undecided += 1
  }
  s.checked = s.made - s.undecided
  s.rate = s.made > 0 ? Math.round((s.eaten / s.made) * 100) : null
  return s
}

export function progressOf(containers: readonly SnapshotContainer[]): Progress {
  const s = statsOf(containers)
  return { madeCount: s.made, eatenCount: s.eaten, remainingCount: s.undecided }
}

function byId(a: SnapshotContainer, b: SnapshotContainer): number {
  return a.containerId - b.containerId
}

/** 오늘의 통: 번호가 가장 작은 "안 정함" 통 (NFR-P3, 통 번호를 고르지 않음) */
export function todayContainerOf(containers: readonly SnapshotContainer[]): SnapshotContainer | null {
  return [...containers].sort(byId).find((c) => c.status === 'UNDECIDED') ?? null
}

/** 다음 통: 오늘의 통 다음 "안 정함" 통. 없으면 null (오늘의 통이 이번 판 마지막 통) */
export function nextContainerOf(containers: readonly SnapshotContainer[]): SnapshotContainer | null {
  const today = todayContainerOf(containers)
  if (!today) return null
  return [...containers].sort(byId).find((c) => c.status === 'UNDECIDED' && c.containerId > today.containerId) ?? null
}

/** 그날 체크한 통 (안 정함은 기록이 아님) */
export function recordsOn(containers: readonly SnapshotContainer[], day: string): SnapshotContainer[] {
  return containers.filter((c) => c.checkedDate === day && c.status !== 'UNDECIDED').sort(byId)
}

/** 바뀜 하나를 사본에 얹음 (사본은 바꾸지 않고 새 값을 돌려줌) */
export function applyChange(plan: PlanSnapshot, change: PendingChange): PlanSnapshot {
  if (change.planId !== plan.planId) return plan
  if (change.kind === 'statusChange') {
    const { newStatus, pressedAt } = change.body
    return {
      ...plan,
      containers: plan.containers.map((c) =>
        c.containerId === change.containerId
          ? { ...c, status: newStatus, checkedDate: newStatus === 'UNDECIDED' ? null : kstDateOf(pressedAt) }
          : c,
      ),
    }
  }
  if (change.kind === 'bulkStatusChange') {
    const picked = new Map(change.body.changes.map((c) => [c.containerId, c]))
    return {
      ...plan,
      containers: plan.containers.map((c) => {
        const p = picked.get(c.containerId)
        return p ? { ...c, status: p.newStatus, checkedDate: kstDateOf(p.pressedAt) } : c
      }),
    }
  }
  if (change.kind === 'blankFill' || change.kind === 'reflection') return { ...plan, containers: applyReviewChange(plan.containers, change) }
  if (change.kind === 'recordContainers') {
    // 통 기록 전 판에만 얹음 (이미 기록한 판이면 서버가 409로 거절함)
    return plan.containers.length === 0 ? { ...plan, status: 'IN_PROGRESS', containers: change.containers } : plan
  }
  return { ...plan, containers: resizeContainers(plan, change.body.containerCount) }
}

/**
 * 판 끝 돌아보기 바뀜을 사본에 얹음 (P18 · P19 규칙과 같게)
 * - 빈칸 메우기: "안 정함" 통만 바꿈 (이미 정한 통은 건너뜀). allEaten이면 빈칸 모두 먹음
 * - 까닭과 양: 못 먹음 통에 "상함이 보임"이면 그 통을 "상해서 버림"으로 바꿈 (FR-07-3)
 */
function applyReviewChange(
  containers: readonly SnapshotContainer[],
  change: Extract<PendingChange, { kind: 'blankFill' | 'reflection' }>,
): SnapshotContainer[] {
  if (change.kind === 'blankFill') {
    const body = change.body
    const picked = new Map<number, ContainerStatus>('fills' in body ? body.fills.map((f) => [f.containerId, f.newStatus]) : [])
    return containers.map((c) => {
      if (c.status !== 'UNDECIDED') return c
      const next = 'allEaten' in body ? 'EATEN' : picked.get(c.containerId)
      return next ? { ...c, status: next } : c
    })
  }
  const { containerAnswers, sameReasonForAll } = change.body
  const spoiledIds = new Set(
    sameReasonForAll === 'LOOKED_SPOILED'
      ? containers.map((c) => c.containerId)
      : (containerAnswers ?? []).filter((a) => a.answer === 'LOOKED_SPOILED').map((a) => a.containerId),
  )
  return containers.map((c) => (c.status === 'NOT_EATEN' && spoiledIds.has(c.containerId) ? { ...c, status: 'DISCARDED_SPOILED' } : c))
}

/**
 * 만든 통 수 고치기를 사본에 얹음 (P10 규칙과 같게)
 * - 늘림: 가장 큰 통 번호 + 1부터 "안 정함"으로 붙임, 먹을 날 순서는 마지막 먹을 날 (서버가 응답으로 번호를 확정)
 * - 줄임: "안 정함" 통 가운데 번호가 큰 것부터 뺌. 체크한 통은 빼지 않음
 */
function resizeContainers(plan: PlanSnapshot, count: number): SnapshotContainer[] {
  const list = [...plan.containers].sort(byId)
  if (count > list.length) {
    let next = list.reduce((m, c) => Math.max(m, c.containerId), 0) + 1
    const lastOrder = Math.max(1, plan.mealDates.length)
    while (list.length < count) {
      list.push({ containerId: next, mealDayOrder: lastOrder, status: 'UNDECIDED', checkedDate: null, challengePhotoId: null, menu: null })
      next += 1
    }
    return list
  }
  while (list.length > count) {
    const idx = list.findLastIndex((c) => c.status === 'UNDECIDED')
    if (idx < 0) break
    list.splice(idx, 1)
  }
  return list
}

export function applyPending(plan: PlanSnapshot, changes: readonly PendingChange[]): PlanSnapshot {
  return changes.reduce(applyChange, plan)
}

/**
 * P01 응답 위에 못 보낸 바뀜을 얹음. 사본이 있으면 진행 현황·오늘의 통도 사본에서 다시 셈 (서버 규칙과 같은 식)
 */
export function overlayToday(today: TodayResponse, changes: readonly PendingChange[]): TodayResponse {
  // 돌아옴 카드의 통은 몰아 체크를 기기에 남기면 바로 빠짐 (서버 응답 전)
  const decided = new Set(changes.flatMap((c) => (c.kind === 'bulkStatusChange' ? c.body.changes.map((x) => x.containerId) : [])))
  if (decided.size > 0 && today.returnContainers.length > 0) {
    today = { ...today, returnContainers: today.returnContainers.filter((c) => !decided.has(c.containerId)) }
  }
  if (!today.plan) return today
  const plan = applyPending(today.plan, changes)
  if (plan.containers.length === 0) return { ...today, plan }
  // 통 기록 전(B) 판에 만든 통 기록을 얹으면 진행 중(A)으로 보임 (08 → 10 "5통 중 0통 먹음")
  const status = today.status === 'BEFORE_RECORD' ? 'IN_PROGRESS' : today.status
  const tc = status === 'IN_PROGRESS' ? todayContainerOf(plan.containers) : null
  return {
    ...today,
    status,
    plan,
    progress: progressOf(plan.containers),
    todayContainer: tc ? { containerId: tc.containerId, mealDayOrder: tc.mealDayOrder, status: tc.status, menu: tc.menu } : null,
  }
}

/** 오늘 화면 단계 (uiux 4-10 상태 A · B · C · G) */
export type TodayPhase = 'none' | 'before-record' | 'active' | 'review'

export type ReviewKind = 'all-eaten' | 'all-decided' | 'period-over' | 'no-record'

export interface ReviewReady {
  kind: ReviewKind
  stats: PlanStats
  /** 마지막 먹을 날이 지났는지 (오늘이 마지막 먹을 날 다음 날 이후) */
  periodOver: boolean
  /** 마지막 먹을 날 (판 기간 끝) */
  lastMealDate: string | null
  /** 판 기간 안에 다 정함 → "통을 더 만들었어요"(12) 길도 남김 */
  inPeriod: boolean
}

function lastOf(days: readonly string[]): string | null {
  return days.length ? [...days].sort()[days.length - 1] : null
}

/**
 * 판 돌아보기 입구를 보일지 (10 상태 G · 13 · 20 · 21 띠)
 * - 서버가 판 끝(ENDED)이라 했거나, 진행 중인데 모든 통을 정했거나, 마지막 먹을 날이 지났을 때 (UFR-PREP-290)
 */
export function reviewReadyOf(today: TodayResponse, todayIso: string): ReviewReady | null {
  const plan = today.plan
  if (!plan || (today.status !== 'IN_PROGRESS' && today.status !== 'ENDED')) return null
  const stats = statsOf(plan.containers)
  const lastMealDate = lastOf(plan.mealDates)
  const periodOver = lastMealDate !== null && todayIso > lastMealDate
  const allDecided = stats.made > 0 && stats.undecided === 0
  if (today.status === 'IN_PROGRESS' && !allDecided && !periodOver) return null
  let kind: ReviewKind
  if (stats.made === 0) kind = 'no-record'
  else if (allDecided) kind = stats.eaten === stats.made ? 'all-eaten' : 'all-decided'
  else kind = 'period-over'
  return { kind, stats, periodOver, lastMealDate, inPeriod: today.status === 'IN_PROGRESS' && !periodOver }
}

export function todayPhaseOf(today: TodayResponse, todayIso: string): TodayPhase {
  if (today.status === 'NO_PLAN' || !today.plan) return 'none'
  if (reviewReadyOf(today, todayIso)) return 'review'
  if (today.status === 'BEFORE_RECORD' || today.plan.containers.length === 0) return 'before-record'
  return 'active'
}

/** 안 정한 통을 부르는 말: 판 진행 중 "남은 통", 판이 끝나면 "체크 안 된 통" (기간이 지난 통을 먹을 통처럼 말하지 않음, M3) */
export function undecidedLabel(ended: boolean): string {
  return ended ? '체크 안 된 통' : '남은 통'
}

/** 화면 읽기용 한 줄: "5통 중 4통 먹음, 80퍼센트, 남은 통 1개" (판이 끝났으면 "체크 안 된 통 1개") */
export function speakStats(s: PlanStats, opts: { ended?: boolean } = {}): string {
  let t = `${s.made}통 중 ${s.eaten}통 먹음`
  if (s.rate !== null) t += `, ${s.rate}퍼센트`
  if (s.undecided) t += `, ${undecidedLabel(!!opts.ended)} ${s.undecided}개`
  return t
}

/** 체크 가능한 통인지 (판 진행 중, 그 통이 있음) */
export function canCheck(today: TodayResponse, containerId: number): boolean {
  return today.status === 'IN_PROGRESS' && !!today.plan?.containers.some((c) => c.containerId === containerId)
}

export function containerOf(plan: PlanSnapshot | null | undefined, containerId: number): SnapshotContainer | null {
  return plan?.containers.find((c) => c.containerId === containerId) ?? null
}

/** 같은 상태로 바꾸는지 (보내지 않음) */
export function isSameStatus(plan: PlanSnapshot | null | undefined, containerId: number, status: ContainerStatus): boolean {
  return containerOf(plan, containerId)?.status === status
}
