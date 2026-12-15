/**
 * 판 짜기 · 만든 통 훅 (02 · 03 · 08 · 09 · 14, 가입·로그인은 hooks/useAuthActions)
 * - 가입 전에는 /api/prep/* 를 부르지 않음 (외부 시퀀스 01 SC7): 범위는 config/planDefaults, 달력은 오늘이 든 주부터
 * - 가입 뒤에는 P03 범위 · 안내, P04 · P05 달력
 * - 판 시작(P06)은 같은 내용으로 다시 누르면 같은 멱등 키 (끊김 · 5xx 뒤 판이 두 번 생기지 않음)
 * - 만든 통 기록(P09)은 기기 먼저 → 보낼 목록 (외부 시퀀스 04 3장)
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { FIRST_PLAN_DEFAULTS, type PlanRangesDefault } from '@/config/planDefaults'
import type { MyMenuSummary, PlanGuideResponse, SnapshotContainer, TodayResponse } from '@/domain/plan/types'
import { track } from '@/services/analytics/track'
import { planCreationService } from '@/services/api/planCreation'
import { prepService } from '@/services/api/prepService'
import { ApiError } from '@/services/api/errors'
import { recipeService } from '@/services/api/recipeService'
import { hasLoginSession } from '@/services/auth/login'
import { getSessionVersion, subscribeSession } from '@/services/auth/tokenSession'
import { deviceDb } from '@/services/device/db'
import {
  clearContainersForm,
  clearPlanDraft,
  clearStartedPlan,
  loadStartedPlan,
  saveStartedPlan,
  type StartedPlan,
} from '@/services/device/planDraft'
import { addOutboxItem, newIdempotencyKey } from '@/services/outbox/outboxStore'
import { flushOutbox } from '@/services/outbox/outboxSync'
import type { PrepBody } from '@/types/api'
import { invalidatePlanState } from './planStateSync'
import { queryKeys } from './queryKeys'
import { useSessionSub } from './useSession'
import { useTodayView } from './useToday'

const GUIDE_STALE_MS = 10 * 60_000
/** 공통 보관 안내 (레시피안내 메모리 캐시 5분과 같게, 가정) */
const STORAGE_GUIDE_STALE_MS = 5 * 60_000

const creationKeys = {
  commonStorageGuide: () => ['commonStorageGuide'] as const,
  pendingOutboxCount: () => ['pendingOutboxCount'] as const,
}

/* ---------------------------------------------------------------- 로그인 */

/** 이 기기에 로그인이 남아 있는지 (가입·로그인·로그아웃으로 세션이 바뀌면 따라 바뀜) */
export function useLoginState() {
  useSyncExternalStore(subscribeSession, getSessionVersion)
  const loggedIn = hasLoginSession()
  const refresh = useCallback(() => hasLoginSession(), [])
  return { loggedIn, refresh }
}

/** 01: 로그인이 풀린 기기에 남은 못 보낸 체크 수 (모든 사용자 몫) */
export function usePendingOutboxCount(enabled: boolean) {
  return useQuery({
    queryKey: creationKeys.pendingOutboxCount(),
    enabled,
    networkMode: 'always',
    queryFn: async () => {
      const db = await deviceDb()
      if (!db) return 0
      try {
        return await db.count('outbox')
      } catch {
        return 0
      }
    },
  })
}

/* ---------------------------------------------------------------- 02 · 03 범위 · 안내 · 달력 */

export interface PlanGuideState {
  /** 쓸 범위 (가입 뒤 P03, 가입 전 · 못 받음 화면 파일 값) */
  ranges: PlanRangesDefault
  guide: PlanGuideResponse | null
  /** 가입했는데 P03을 못 받음 → 규칙 4 */
  failed: boolean
  isLoading: boolean
  /**
   * 화면에 들어온 뒤 P03을 아직 새로 받지 못함 (받아 둔 값은 지난 판 때 값일 수 있음, GAP-13).
   * 이때는 guide의 진행 중 판 번호로 막지 않고 판 시작도 보내지 않음. 새로 받기가 실패해도 풀림
   */
  checking: boolean
}

/**
 * 회원 줄이 아직 없음 (401 MEMBER_NOT_FOUND, 회원은 P06 판 시작 때 생김)
 * - P03: D-42로 서버가 회원 없음도 200 규칙 1을 줌. 이 예외는 서버 반영 전 · 옛 서버에서만 걸림 (남겨도 동작 같음)
 * - P01: 회원 없음은 401 그대로(D-42 버린 안 나). 다시 로그인한 새 계정을 가르는 데 씀 (useAccountKind)
 */
export function isNewMemberError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'MEMBER_NOT_FOUND'
}

/**
 * P03 안내 바탕 (03). loggedIn이 아니면 부르지 않음
 * - 03에 들어올 때마다 새로 받음 (refetchOnMount 'always'): 판 시작 가능 여부(진행 중 판)는 최신 값으로 판단 (GAP-13)
 */
export function usePlanGuideState(loggedIn: boolean): PlanGuideState {
  const sub = useSessionSub()
  const q = useQuery({
    queryKey: queryKeys.planGuide(sub),
    enabled: loggedIn && !!sub,
    staleTime: GUIDE_STALE_MS,
    refetchOnMount: 'always',
    retry: 0,
    queryFn: ({ signal }) => prepService.getPlanGuide(signal),
  })
  // 들어올 때 받기가 끝났는지 (성공 · 실패 모두). 그 뒤 화면 다시 보임 때 받기는 막지 않음
  const fetching = q.fetchStatus === 'fetching'
  const [entryFetchDone, setEntryFetchDone] = useState(false)
  if (!entryFetchDone && !fetching) setEntryFetchDone(true)
  const checking = loggedIn && !!sub && !entryFetchDone && fetching
  return useMemo(
    () => ({
      ranges: q.data?.ranges ?? FIRST_PLAN_DEFAULTS.ranges,
      guide: q.data ?? null,
      failed: loggedIn && q.isError && !isNewMemberError(q.error),
      isLoading: loggedIn && q.isPending,
      checking,
    }),
    [loggedIn, q.data, q.isError, q.error, q.isPending, checking],
  )
}

/* ---------------------------------------------------------------- 03 · 04 판 시작 */

export interface StartPlanInput {
  mealDates: string[]
  confirmedContainerCount: number
  suggestedContainerCount: number
  guideRuleNo: number
}

/** P06 판 시작. 같은 내용으로 다시 보내면 같은 멱등 키 */
export function useStartPlan() {
  const sub = useSessionSub()
  const queryClient = useQueryClient()
  const attempt = useRef<{ sig: string; key: string } | null>(null)
  return useMutation({
    mutationFn: (input: StartPlanInput) => {
      const body: PrepBody<'startPlan'> = {
        mealDates: [...input.mealDates].sort(),
        confirmedContainerCount: input.confirmedContainerCount,
        suggestedContainerCount: input.suggestedContainerCount,
        guideRuleNo: input.guideRuleNo,
        // v1.1: 회원은 가입(A01·A03)에서 만들어지고 동의도 거기서 받음. 판 시작은 회원을 만들지 않음 (D-60)
        consent: null,
        oneContainerShortcut: false,
      }
      const sig = JSON.stringify(body)
      if (!attempt.current || attempt.current.sig !== sig) attempt.current = { sig, key: newIdempotencyKey() }
      return planCreationService.startPlan(body, attempt.current.key)
    },
    onSuccess: (res, input) => {
      attempt.current = null
      track({
        name: 'plan_start',
        params: {
          meal_count: input.mealDates.length,
          container_count: input.confirmedContainerCount,
          suggested_count: input.suggestedContainerCount,
          followed_guide: input.confirmedContainerCount === input.suggestedContainerCount ? 'yes' : 'no',
        },
      })
      clearPlanDraft()
      clearContainersForm()
      if (sub) {
        saveStartedPlan({
          sub,
          planId: res.planId,
          mealDates: [...input.mealDates].sort(),
          suggestedContainerCount: input.suggestedContainerCount,
          confirmedContainerCount: input.confirmedContainerCount,
        })
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.today(sub) })
      // 진행 중 판 번호 · 달력이 바뀜 (GAP-13)
      invalidatePlanState(queryClient)
    },
  })
}

/* ---------------------------------------------------------------- 08 만든 통 */

export interface ContainersPlan {
  planId: number
  mealDates: string[]
  /** 안내 통 수 (03에서 정한 확정 통 수, 모르면 먹을 날 수) */
  suggestedCount: number
  myMenus: MyMenuSummary[]
  /** 이 판이 챌린지에 묶였는지 (P01 challengeBound, 아직 모르면 null → 09 안내 글은 반에 보이는 쪽, D-85) */
  challengeBound: boolean | null
}

export type ContainersPlanState =
  | { kind: 'loading' }
  | { kind: 'none' }
  | { kind: 'recorded' }
  | { kind: 'ready'; plan: ContainersPlan }

function fromStarted(s: StartedPlan): ContainersPlan {
  return { planId: s.planId, mealDates: s.mealDates, suggestedCount: s.confirmedContainerCount, myMenus: [], challengeBound: null }
}

/** 판 사본(P01 `plan`)과 기기의 시작한 판 기록으로 08에서 쓸 판을 고름 */
export function pickContainersPlan(today: TodayResponse | null, started: StartedPlan | null, loading: boolean): ContainersPlanState {
  const plan = today?.plan ?? null
  if (plan && plan.status === 'BEFORE_RECORD' && plan.containers.length === 0) {
    const same = started && started.planId === plan.planId ? started : null
    return {
      kind: 'ready',
      plan: {
        planId: plan.planId,
        mealDates: plan.mealDates,
        suggestedCount: same?.confirmedContainerCount ?? plan.mealDates.length,
        myMenus: plan.myMenus,
        challengeBound: today?.challengeBound ?? null,
      },
    }
  }
  if (started) {
    if (plan && plan.planId === started.planId && plan.containers.length > 0) return { kind: 'recorded' }
    return { kind: 'ready', plan: fromStarted(started) }
  }
  if (loading) return { kind: 'loading' }
  return plan && plan.containers.length > 0 ? { kind: 'recorded' } : { kind: 'none' }
}

export function useContainersPlan(): ContainersPlanState {
  const sub = useSessionSub()
  const view = useTodayView()
  const [started] = useState(() => loadStartedPlan(sub))
  return useMemo(() => pickContainersPlan(view.today, started, view.isLoading), [view.today, started, view.isLoading])
}

export interface AddMyMenuInput {
  name: string
  /** 고른 그림 열쇠 (안 골랐으면 없음 = 첫 글자) */
  imageKey?: string | null
}

/** P07 내 메뉴 이름 적기. 같은 이름 · 같은 그림으로 다시 누르면 같은 멱등 키 (열쇠가 다르면 새 키) */
export function useAddMyMenu(planId: number) {
  const attempt = useRef<{ sig: string; key: string } | null>(null)
  return useMutation({
    mutationFn: ({ name, imageKey }: AddMyMenuInput) => {
      const body: PrepBody<'addMyMenu'> = imageKey ? { name, imageKey } : { name }
      const sig = JSON.stringify(body)
      if (!attempt.current || attempt.current.sig !== sig) attempt.current = { sig, key: newIdempotencyKey() }
      return planCreationService.addMyMenu(planId, body, attempt.current.key)
    },
    onSuccess: () => {
      attempt.current = null
    },
  })
}

/** P09 만든 통 기록: 기기 먼저 저장 → 화면 바로 바뀜 → 보낼 목록이 보냄 */
export function useRecordContainers() {
  const sub = useSessionSub()
  return useCallback(
    async (planId: number, body: PrepBody<'recordContainers'>, containers: SnapshotContainer[]) => {
      if (!sub) return null
      const item = await addOutboxItem(sub, { kind: 'recordContainers', planId, body, containers })
      track({ name: 'containers_record', params: { container_count: body.containerCount } })
      clearStartedPlan()
      clearContainersForm()
      void flushOutbox()
      return item
    },
    [sub],
  )
}

/* ---------------------------------------------------------------- 08 · 14 공통 보관 안내 */

/** R04 공통 보관 안내 3줄 (로그인 없이) */
export function useCommonStorageGuide() {
  return useQuery({
    queryKey: creationKeys.commonStorageGuide(),
    staleTime: STORAGE_GUIDE_STALE_MS,
    retry: 0,
    queryFn: ({ signal }) => recipeService.getCommonStorageGuide(signal),
  })
}

/* ---------------------------------------------------------------- 01 다시 로그인 뒤 */

/** P01 응답 또는 오류로 계정 종류를 가름 (순수 함수, useAccountKind가 씀) */
export function accountKindOf(today: TodayResponse | null, error: unknown): 'new' | 'member' {
  if (today) return today.status === 'NO_PLAN' && !today.lastPlanId && !today.nextPlanDate ? 'new' : 'member'
  return isNewMemberError(error) ? 'new' : 'member'
}

/**
 * 다시 로그인한 뒤 갈 곳: 지난 기록이 없는 새 계정이면 'new'(02), 아니면 'member'(10) (uiux 4-4 다시 로그인)
 * - 회원 줄이 없는 새 sub는 P01이 401 MEMBER_NOT_FOUND → 'new' (회원은 02 → 03 → P06에서 생김)
 * - 그 밖 오류(끊김 · 5xx · 진입점 401)는 지금처럼 'member' → 10 (10이 기기 사본 · 오류 안내를 맡음)
 * - 쿼리 캐시를 거치지 않고 부름: 새 계정의 401이 "다시 로그인해 주세요" 알림(OutboxSyncBridge)으로 번지지 않게.
 *   받으면 오늘 값 캐시에 넣어 10이 다시 부르지 않게 함
 */
export function useAccountKind() {
  const queryClient = useQueryClient()
  const sub = useSessionSub()
  return useCallback(async (): Promise<'new' | 'member'> => {
    try {
      const t = await prepService.getToday()
      queryClient.setQueryData(queryKeys.today(sub), t)
      return accountKindOf(t, null)
    } catch (error) {
      return accountKindOf(null, error)
    }
  }, [queryClient, sub])
}

/** 로그인 바로 뒤 판 시작 전에 P03을 받아 둠 (안내 통 수 · 규칙 번호를 서버 값으로 맞춤). 실패하면 null */
/** 로그인 바로 뒤 P03을 한 번 받아 옴. guide null + failed false = 첫 가입(회원 아직 없음) → 첫 판 안내 */
export interface FetchedPlanGuide {
  guide: PlanGuideResponse | null
  failed: boolean
}

/**
 * latest: 받아 둔 값을 쓰지 않고 서버 값을 기다림 (이미 받는 중이면 그 받기를 함께 기다림, 03 들어올 때 받는 중 판 시작)
 */
export function useFetchPlanGuide() {
  const queryClient = useQueryClient()
  const sub = useSessionSub()
  return useCallback(async (options: { latest?: boolean } = {}): Promise<FetchedPlanGuide> => {
    try {
      const guide = await queryClient.fetchQuery({
        queryKey: queryKeys.planGuide(sub),
        staleTime: options.latest ? 0 : GUIDE_STALE_MS,
        retry: 0,
        queryFn: ({ signal }) => prepService.getPlanGuide(signal),
      })
      return { guide, failed: false }
    } catch (error) {
      return { guide: null, failed: !isNewMemberError(error) }
    }
  }, [queryClient, sub])
}
