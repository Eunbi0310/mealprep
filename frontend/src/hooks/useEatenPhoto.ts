/**
 * 챌린지 판 "먹음" + 사진 (28 먹음 사진 아래 창이 부름, D-66 · C-6 · C-8)
 * - 연결됐을 때만 보냄: navigator.onLine이 거짓이거나 요청이 연결 오류·시간 초과면 "연결되면 다시 눌러 주세요", 기록하지 않음 (보낼 목록에 안 넣음)
 * - 성공하면 오늘 값(P01 사본)에 먹음을 얹고, 이 기기 사진 저장소에도 넣음 (10 · 13의 사진 줄이 그대로 보임)
 * - 서버가 거절하면(4xx) 서버 문구를 그대로 돌려줌. 판이 바뀌었을 수 있어 오늘 값을 다시 받음
 */
import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { OFFLINE_PHOTO_MESSAGE } from '@/domain/challenge/challenge'
import { overlayToday } from '@/domain/plan/planView'
import type { TodayResponse } from '@/domain/plan/types'
import { secondsToCheck, track } from '@/services/analytics/track'
import { challengeService } from '@/services/api/challengeService'
import { ApiError, type ApiErrorCode } from '@/services/api/errors'
import { savePlanCopy } from '@/services/device/planCopy'
import { photoKey, savePhoto } from '@/services/device/photoStore'
import type { ShrunkPhoto } from '@/services/device/photoResize'
import { kstDateTime } from '@/utils/kstDate'
import { markUploaded } from '@/services/challenge/photoSync'
import { invalidateChallengeViews } from './useChallenge'
import { queryKeys } from './queryKeys'
import { useSessionSub } from './useSession'

export interface EatenPhotoInput {
  planId: number
  containerId: number
  photo: ShrunkPhoto
  /** 10에서 누르면 AT_THE_TIME, 13 고치기면 CORRECTION */
  method: 'AT_THE_TIME' | 'CORRECTION'
  screenOpenedAt?: string | null
  /** 이미 먹음인 통에 사진만 붙임 ("반에 사진 올리기"): 오늘 값에 먹음을 다시 얹지 않음 */
  attachOnly?: boolean
}

export type EatenPhotoResult =
  | { ok: true }
  | { ok: false; message: string; offline: boolean; code: ApiErrorCode | null }

export function useEatenWithPhoto() {
  const sub = useSessionSub()
  const queryClient = useQueryClient()

  return useCallback(
    async (input: EatenPhotoInput): Promise<EatenPhotoResult> => {
      if (!sub) return { ok: false, message: OFFLINE_PHOTO_MESSAGE, offline: false, code: null }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { ok: false, message: OFFLINE_PHOTO_MESSAGE, offline: true, code: null }
      }
      const pressedAt = kstDateTime()
      try {
        await challengeService.checkEatenWithPhoto(input.planId, input.containerId, {
          photo: input.photo.blob,
          method: input.method,
          pressedAt,
          screenOpenedAt: input.screenOpenedAt ?? null,
        })
      } catch (e) {
        if (e instanceof ApiError) {
          // 연결 끊김 · 시간 초과(status 0)는 기록하지 않고 다시 누르게 함
          if (e.status === 0) return { ok: false, message: OFFLINE_PHOTO_MESSAGE, offline: true, code: e.code }
          void queryClient.invalidateQueries({ queryKey: queryKeys.today(sub) })
          return { ok: false, message: e.message, offline: false, code: e.code }
        }
        return { ok: false, message: OFFLINE_PHOTO_MESSAGE, offline: true, code: null }
      }

      // 서버가 받음 → 같은 통을 자동 올리기가 또 올리지 않게 표시, 오늘 값에 먹음을 얹고 기기 사본에 씀
      markUploaded(sub, input.planId, input.containerId)
      if (!input.attachOnly) {
        const atTheTime = input.method === 'AT_THE_TIME'
        track({
          name: 'meal_check',
          params: {
            status: 'eaten',
            check_method: atTheTime ? 'at_the_time' : 'correction',
            with_photo: 'yes',
            // 28은 10에서는 그때 체크, 13에서는 고침으로만 열림
            place: atTheTime ? 'today' : 'plan',
            ...secondsToCheck(input.screenOpenedAt, pressedAt),
          },
        })
      }
      const key = queryKeys.today(sub)
      const current = queryClient.getQueryData<TodayResponse>(key)
      if (!input.attachOnly && current?.plan?.planId === input.planId) {
        const merged = overlayToday(current, [
          {
            kind: 'statusChange',
            planId: input.planId,
            containerId: input.containerId,
            body: {
              newStatus: 'EATEN',
              method: input.method,
              swapped: false,
              openedGuideId: null,
              pressedAt,
              screenOpenedAt: input.screenOpenedAt ?? null,
            },
          },
        ])
        queryClient.setQueryData(key, merged)
        void savePlanCopy(sub, merged)
      }
      void queryClient.invalidateQueries({ queryKey: key })
      invalidateChallengeViews(queryClient)
      await savePhoto({
        key: photoKey(sub, input.planId, input.containerId),
        sub,
        planId: input.planId,
        containerId: input.containerId,
        blob: input.photo.blob,
        width: input.photo.width,
        height: input.photo.height,
        savedAt: new Date().toISOString(),
      })
      return { ok: true }
    },
    [sub, queryClient],
  )
}
