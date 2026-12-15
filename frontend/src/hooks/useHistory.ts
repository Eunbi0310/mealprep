/**
 * 20 돌아보기 값 (F-3)
 * - 달력: 한 달의 기록 있는 날(P04) + 그 날들의 통 상태(P05, 날마다 한 번씩). 먹은 통 수와 사진 표시에 씀
 * - 기기 사진: 이 사용자의 사진 전부를 한 번 읽어 `planId:containerId` 열쇠로 찾음
 * - 지난 판 목록: P02. 못 받아도(아직 서버 준비 전 포함) 달력과 최근 판 결과는 그대로 보임
 */
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { monthEndOf, photoLookupKey } from '@/domain/history/month'
import type { ChallengePhoto } from '@/domain/challenge/types'
import { challengeService } from '@/services/api/challengeService'
import { historyService } from '@/services/api/historyService'
import { prepService } from '@/services/api/prepService'
import { listAllPhotos, subscribePhotos } from '@/services/device/photoStore'
import type { PhotoRecord } from '@/services/device/photoTypes'
import { kstDateOf } from '@/utils/kstDate'
import { useMyChallenges } from './useChallenge'
import { queryKeys } from './queryKeys'
import { useSessionSub } from './useSession'

export type DayContainers = Awaited<ReturnType<typeof prepService.getCalendarDay>>['containers']

const DAY_STALE_MS = 60_000

/** 한 달 달력 값. 기록 있는 날마다 P05를 받아 그날 통 상태를 채움 */
export function useMonthRecords(month: string) {
  const sub = useSessionSub()
  const to = monthEndOf(month)
  const calendar = useQuery({
    queryKey: queryKeys.calendar(sub, month, to),
    enabled: !!sub,
    queryFn: ({ signal }) => prepService.getCalendar({ from: month, to }, signal),
  })
  const dates = useMemo(() => calendar.data?.recordedDates ?? [], [calendar.data])
  const days = useQueries({
    queries: dates.map((date) => ({
      queryKey: queryKeys.calendarDay(sub, date),
      staleTime: DAY_STALE_MS,
      retry: 1,
      queryFn: ({ signal }: { signal: AbortSignal }) => prepService.getCalendarDay(date, signal),
    })),
  })
  const daysKey = days.map((d) => d.dataUpdatedAt).join(',')
  const byDate = useMemo(() => {
    const map = new Map<string, DayContainers>()
    dates.forEach((date, i) => {
      const data = days[i]?.data
      if (data) map.set(date, data.containers)
    })
    return map
    // days는 매 렌더 새 배열이라 받은 시각 글자(daysKey)로만 바뀜을 봄
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dates, daysKey])
  return {
    firstPlanStartDate: calendar.data?.firstPlanStartDate ?? null,
    recordedDates: dates,
    byDate,
    isLoading: calendar.isPending,
    isError: calendar.isError,
    /** 기록 있는 날 중 그날 통 상태를 아직 못 받은 날이 있음 */
    daysPending: days.some((d) => d.isPending),
    /** 그날 기록 받기에 실패한 날 */
    failedDates: new Set(dates.filter((_, i) => days[i]?.isError)),
    refetch: () => void calendar.refetch(),
  }
}

/** 이 기기에 남긴 사진 전부 (`planId:containerId` → 사진). 바뀌면 다시 읽음 */
export function useDevicePhotos() {
  const sub = useSessionSub()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['historyPhotos', sub],
    enabled: !!sub,
    networkMode: 'always',
    staleTime: Infinity,
    queryFn: () => listAllPhotos(sub as string),
  })
  useEffect(() => subscribePhotos(() => void queryClient.invalidateQueries({ queryKey: ['historyPhotos'] })), [queryClient])
  return useMemo(() => {
    const byKey = new Map<string, PhotoRecord>()
    for (const p of query.data ?? []) byKey.set(photoLookupKey(p.planId, p.containerId), p)
    return byKey
  }, [query.data])
}

/** P02 지난 판 목록 (끝난 판, 최근 먼저) */
export function useEndedPlans() {
  const sub = useSessionSub()
  return useQuery({
    queryKey: ['endedPlans', sub],
    enabled: !!sub,
    retry: false,
    queryFn: ({ signal }) => historyService.listEndedPlans(signal),
  })
}

/**
 * 그날 내가 반에 남긴 사진 (P33 첫 쪽, 내 챌린지마다). 날짜를 고르기 전에는 부르지 않음
 * - 반 사진에는 판 번호가 없어 "올린 날(한국 날짜) = 그날 · 내가 올린 것"으로 찾음
 */
export function useMyClassPhotosOf(date: string | null) {
  const sub = useSessionSub()
  const mine = useMyChallenges()
  const ids = date ? (mine.data?.challenges ?? []).map((c) => c.challengeId) : []
  const lists = useQueries({
    queries: ids.map((challengeId) => ({
      queryKey: ['historyClassPhotos', sub, challengeId],
      staleTime: DAY_STALE_MS,
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) => challengeService.listPhotos(challengeId, null, signal),
    })),
  })
  const listsKey = lists.map((l) => l.dataUpdatedAt).join(',')
  const idsKey = ids.join(',')
  return useMemo(() => {
    if (!date) return []
    const out: { challengeId: number; photo: ChallengePhoto }[] = []
    ids.forEach((challengeId, i) => {
      for (const photo of lists[i]?.data?.photos ?? []) {
        if (photo.isMe && kstDateOf(photo.uploadedAt) === date) out.push({ challengeId, photo })
      }
    })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, idsKey, listsKey])
}
