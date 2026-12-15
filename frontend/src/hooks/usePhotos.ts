/**
 * 먹음 사진 (선택, 기기 안에만, UFR-PREP-185 · 결정 D-26)
 * - 먹음은 사진 없이 끝남. 사진은 먹음 뒤 덤 (10 방금 먹은 통 줄 · 13 통 아래 창)
 * - 남김: 휴대폰 고르개 → 크기 줄임 → IndexedDB. 처음 한 번 "휴대폰에만 있어요" 알림 띠, 저장소 오래 두기 요청
 * - 뺌: 바로 빠지고 "사진을 뺐어요 · 되돌리기" 5초 (확인 창 없음, uiux 4-13)
 * - 사진은 완료율 · 판 결과에 쓰지 않음
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo } from 'react'
import { useFeedback } from '@/components/common/feedbackContext'
import { pickImageFile } from '@/services/device/pickFile'
import { requestPersistentStorage } from '@/services/device/persistStorage'
import { PHOTO_MESSAGES, PhotoError, shrinkPhoto } from '@/services/device/photoResize'
import { listPhotos, photoKey, removePhoto, savePhoto, subscribePhotos } from '@/services/device/photoStore'
import type { PhotoRecord } from '@/services/device/photoTypes'
import { useSessionSub } from './useSession'

/** 처음 사진을 남길 때 한 번만 보이는 알림 띠 (uiux 4-10, 12장 41번) */
export const FIRST_PHOTO_NOTICE = '사진은 이 휴대폰에만 있어요. 반 챌린지에 참여하면 먹은 통 사진이 반에도 올라가요'
const NOTICE_KEY_PREFIX = 'mealprep.photoNotice.'

function noticeShown(sub: string): boolean {
  try {
    return window.localStorage.getItem(NOTICE_KEY_PREFIX + sub) === '1'
  } catch {
    return false
  }
}

function markNoticeShown(sub: string): void {
  try {
    window.localStorage.setItem(NOTICE_KEY_PREFIX + sub, '1')
  } catch {
    // 저장소를 못 쓰는 기기: 다음에 한 번 더 보일 뿐
  }
}

export function usePlanPhotos(planId: number | null) {
  const sub = useSessionSub()
  const queryClient = useQueryClient()
  const { toast, announce } = useFeedback()
  const queryKey = useMemo(() => ['photos', sub, planId] as const, [sub, planId])

  const query = useQuery({
    queryKey,
    enabled: !!sub && planId !== null,
    networkMode: 'always',
    staleTime: Infinity,
    queryFn: () => listPhotos(sub as string, planId as number),
  })

  useEffect(() => subscribePhotos(() => void queryClient.invalidateQueries({ queryKey: ['photos'] })), [queryClient])

  const photos = useMemo(() => new Map((query.data ?? []).map((p) => [p.containerId, p])), [query.data])

  /** 사진 남기기 · 바꾸기. 고르지 않고 닫으면 아무 일 없음 */
  const addPhoto = useCallback(
    async (containerId: number, name: string): Promise<boolean> => {
      if (!sub || planId === null) return false
      const file = await pickImageFile()
      if (!file) return false
      try {
        const shrunk = await shrinkPhoto(file)
        const result = await savePhoto({
          key: photoKey(sub, planId, containerId),
          sub,
          planId,
          containerId,
          blob: shrunk.blob,
          width: shrunk.width,
          height: shrunk.height,
          savedAt: new Date().toISOString(),
        })
        if (!result.ok) throw new PhotoError(PHOTO_MESSAGES.cannotSave)
        void requestPersistentStorage()
        if (result.removedOldest) toast('저장 공간이 모자라 가장 오래된 사진 1장을 지웠어요')
        else if (!noticeShown(sub)) {
          markNoticeShown(sub)
          toast(FIRST_PHOTO_NOTICE)
        } else toast('사진을 남겼어요')
        announce(`${name} 사진을 남겼어요`)
        return true
      } catch (e) {
        const message = e instanceof PhotoError ? e.message : PHOTO_MESSAGES.cannotSave
        toast(message)
        announce(`${message}. 먹음 기록은 그대로예요`)
        return false
      }
    },
    [sub, planId, toast, announce],
  )

  /** 사진 빼기 + 되돌리기 5초 */
  const dropPhoto = useCallback(
    async (containerId: number, name: string, options: { undo?: boolean } = { undo: true }) => {
      if (!sub || planId === null) return
      const removed = await removePhoto(sub, planId, containerId)
      if (!removed || options.undo === false) return
      toast('사진을 뺐어요', {
        actionText: '되돌리기',
        onAction: () => void savePhoto(removed).then(() => announce(`${name} 사진을 되돌렸어요`)),
      })
      announce('사진을 뺐어요, 되돌리기 버튼')
    },
    [sub, planId, toast, announce],
  )

  return { photos, addPhoto, dropPhoto, isLoading: query.isPending }
}

export type { PhotoRecord }
