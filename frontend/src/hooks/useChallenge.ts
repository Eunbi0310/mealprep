/**
 * 반 챌린지 화면 값 (v1.1, 25 ~ 27 · 10 우리 반 카드)
 * - 조회: 내 목록(P31) · 반 화면(P26) · 사진 목록(P33) · 사진 한 장(P34, 그림 파일)
 * - 바꾸기: 만들기(P30) · 참여(P25) · 그만두기(P27). 멱등 키는 같은 눌림 안에서 다시 눌러도 그대로 (끊겼다 다시 눌러도 한 번만 반영)
 * - 반 화면 실패는 그 화면 안에서만 안내. 끼니 체크(10)와 이어지지 않음
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { normalizeInviteCode, isInviteCodeShape } from '@/domain/challenge/challenge'
import type { CreateChallengeRequest } from '@/domain/challenge/types'
import { track } from '@/services/analytics/track'
import { challengeService } from '@/services/api/challengeService'
import { clearInviteCode } from '@/services/device/inviteCode'
import { useSessionSub } from './useSession'

export const challengeKeys = {
  mine: (sub: string | null) => ['challenges', sub] as const,
  board: (sub: string | null, id: number | null) => ['challengeBoard', sub, id] as const,
  calendar: (sub: string | null, id: number | null) => ['challengeCalendar', sub, id] as const,
  photos: (sub: string | null, id: number | null) => ['challengePhotos', sub, id] as const,
  photo: (sub: string | null, id: number, photoId: number) => ['challengePhoto', sub, id, photoId] as const,
  invite: (sub: string | null, code: string) => ['challengeInvite', sub, code] as const,
}

/** 반 화면 켜 둔 동안 다른 사람 기록이 1분 안에 보이게 다시 읽는 간격 (H-1) */
export const BOARD_REFRESH_MS = 60_000

/** 먹음 · 되돌림 · 사진 올림 · 만들기 · 참여 뒤 반 화면 · 사진 · 달력을 새로 읽게 함 (화면에 떠 있는 것은 바로) */
export function invalidateChallengeViews(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ['challengeBoard'] })
  void queryClient.invalidateQueries({ queryKey: ['challengePhotos'] })
  // 같은 통에 다시 올리면 사진 번호가 같아도 내용이 바뀜: 받아 둔 사진 파일도 새로 받게 함
  void queryClient.invalidateQueries({ queryKey: ['challengePhoto'] })
  void queryClient.invalidateQueries({ queryKey: ['challengeCalendar'] })
  // 돌아보기 달력 · 그날 반에 남긴 사진
  void queryClient.invalidateQueries({ queryKey: ['historyClassPhotos'] })
  void queryClient.invalidateQueries({ queryKey: ['calendar'] })
  void queryClient.invalidateQueries({ queryKey: ['calendarDay'] })
}

/** 한 번의 "누르기"마다 새 키, 성공하면 다음 누르기용 새 키 (실패 뒤 다시 누르면 같은 키) */
function useIdempotencyKey() {
  const ref = useRef<string | null>(null)
  return {
    current: () => (ref.current ??= crypto.randomUUID()),
    reset: () => {
      ref.current = null
    },
  }
}

/** P31 내 챌린지 목록 (10 우리 반 카드). 체험판은 빈 목록 */
export function useMyChallenges() {
  const sub = useSessionSub()
  return useQuery({
    queryKey: challengeKeys.mine(sub),
    enabled: !!sub,
    queryFn: ({ signal }) => challengeService.list(signal),
  })
}

/** P24 초대 번호로 안내 찾기. 번호 모양이 맞을 때만 부름 */
export function useInviteLookup(rawCode: string) {
  const sub = useSessionSub()
  const code = normalizeInviteCode(rawCode)
  return useQuery({
    queryKey: challengeKeys.invite(sub, code),
    enabled: !!sub && isInviteCodeShape(code),
    retry: false,
    queryFn: ({ signal }) => challengeService.findByInvite(code, signal),
  })
}

/** P26 반 화면 */
export function useChallengeBoard(challengeId: number | null) {
  const sub = useSessionSub()
  return useQuery({
    queryKey: challengeKeys.board(sub, challengeId),
    enabled: !!sub && challengeId !== null,
    retry: false,
    refetchOnWindowFocus: true,
    refetchOnMount: 'always',
    refetchInterval: BOARD_REFRESH_MS,
    queryFn: ({ signal }) => challengeService.getBoard(challengeId as number, signal),
  })
}

/** P39 챌린지 달력 (기간 전체 한 번). 열 때마다 새로 읽고, 먹음·되돌림·그만두기·다시 참여 뒤에는 ['challengeCalendar']를 비워 다시 읽게 함 */
export function useChallengeCalendar(challengeId: number | null) {
  const sub = useSessionSub()
  return useQuery({
    queryKey: challengeKeys.calendar(sub, challengeId),
    enabled: !!sub && challengeId !== null,
    retry: false,
    refetchOnWindowFocus: true,
    refetchOnMount: 'always',
    refetchInterval: BOARD_REFRESH_MS,
    queryFn: ({ signal }) => challengeService.getCalendar(challengeId as number, signal),
  })
}

/** P33 반 사진 목록 (다음 30장은 "더 보기") */
export function useChallengePhotos(challengeId: number | null) {
  const sub = useSessionSub()
  return useInfiniteQuery({
    queryKey: challengeKeys.photos(sub, challengeId),
    enabled: !!sub && challengeId !== null,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: BOARD_REFRESH_MS,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam, signal }) => challengeService.listPhotos(challengeId as number, pageParam, signal),
    getNextPageParam: (last) => last.nextCursor,
  })
}

/** P34 사진 한 장을 그림 파일로 받음 (한 번 받으면 이 화면을 떠나기 전까지 다시 받지 않음) */
export function useChallengePhotoBlob(challengeId: number, photoId: number) {
  const sub = useSessionSub()
  return useQuery({
    queryKey: challengeKeys.photo(sub, challengeId, photoId),
    enabled: !!sub,
    retry: false,
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    queryFn: ({ signal }) => challengeService.fetchPhoto(challengeId, photoId, signal),
  })
}

/** P30 만들기. 새로 만들어지면 내 목록을 다시 받게 함 */
export function useCreateChallenge() {
  const queryClient = useQueryClient()
  const key = useIdempotencyKey()
  return useMutation({
    mutationFn: (body: CreateChallengeRequest) => challengeService.create(body, key.current()),
    onSuccess: (_data, { days }) => {
      key.reset()
      track({ name: 'challenge_create', params: { days } })
      void queryClient.invalidateQueries({ queryKey: ['challenges'] })
      // 진행 중 판이 바로 연결됐을 수 있음: 오늘 화면이 안 떠 있어도 바로 다시 읽음 (읽히면 기기 사진 자동 올리기가 돎)
      void queryClient.refetchQueries({ queryKey: ['today'], type: 'all' })
      invalidateChallengeViews(queryClient)
    },
  })
}

/** P25 참여 (다시 참여하면 지난 날짜가 다시 보이므로 반 화면·달력도 새로 읽게 함) */
export function useJoinChallenge() {
  const queryClient = useQueryClient()
  const key = useIdempotencyKey()
  return useMutation({
    mutationFn: (challengeId: number) => challengeService.join(challengeId, key.current()),
    onSuccess: () => {
      key.reset()
      clearInviteCode()
      track({ name: 'challenge_join', params: {} })
      invalidateChallengeViews(queryClient)
      void queryClient.invalidateQueries({ queryKey: ['challenges'] })
      void queryClient.refetchQueries({ queryKey: ['today'], type: 'all' })
    },
  })
}

/** P27 그만두기 */
export function useQuitChallenge() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (challengeId: number) => challengeService.quit(challengeId),
    onSuccess: () => {
      track({ name: 'challenge_quit', params: {} })
      void queryClient.invalidateQueries({ queryKey: ['challenges'] })
      void queryClient.invalidateQueries({ queryKey: ['challengeBoard'] })
      void queryClient.invalidateQueries({ queryKey: ['challengeCalendar'] })
      void queryClient.invalidateQueries({ queryKey: ['today'] })
    },
  })
}
