/**
 * 프로필 값 (G-2: 내 계정 P29 · 기본 그림 P35 · 사진 P36 · 사진 지우기 P37 · 사진 받기 P38)
 * - 내 계정(['account'])은 21 내 정보와 같은 열쇠를 나눠 씀. 프로필을 바꾸면 내 계정·반 화면·사진·달력을 새로 읽음
 * - 프로필 사진은 Authorization이 필요해 fetch로 받아 그림 파일로 둠. 번호가 바뀔 때마다 새 번호라 한 번 받으면 다시 받지 않음
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { profileService } from '@/services/api/profileService'
import { prepService } from '@/services/api/prepService'
import { getSessionAccount, updateSessionAccount } from '@/services/auth/tokenSession'
import { prepareProfilePhoto } from '@/services/device/profilePhoto'
import type { AccountInfo } from '@/services/api/authService'
import type { PrepSchema } from '@/types/api'
import { useLoginState } from './usePlanCreation'
import { useSessionSub } from './useSession'

export type ProfileImage = PrepSchema<'ProfileImage'>

export interface MyAccount extends AccountInfo {
  /** 체험판·아직 못 받음은 null */
  profile: ProfileImage | null
}

export const profileKeys = {
  account: ['account'] as const,
  photo: (sub: string | null, photoId: number) => ['profilePhoto', sub, photoId] as const,
}

/** P29 내 계정 + 프로필. 로그인할 때 받은 값을 먼저 보이고 P29로 새로 받아 맞춤 */
export function useMyAccount() {
  const { loggedIn } = useLoginState()
  const query = useQuery({
    queryKey: profileKeys.account,
    enabled: loggedIn, // 로그아웃 직후 세션이 지워진 채 다시 받아 401이 나지 않게
    staleTime: 60_000,
    retry: 0,
    queryFn: async ({ signal }): Promise<MyAccount> => {
      const res = await prepService.getMyAccount(signal)
      const next: AccountInfo = { accountType: res.accountType, loginId: res.loginId, nickname: res.nickname }
      updateSessionAccount(next)
      return { ...next, profile: res.profile ?? null }
    },
  })
  const account: MyAccount | null = query.data ?? (getSessionAccount() ? { ...(getSessionAccount() as AccountInfo), profile: null } : null)
  return { account, query }
}

/** P38 프로필 사진 한 장을 그림 파일로 받음. 사진이 없으면(null) 부르지 않음 */
export function useProfilePhotoBlob(photoId: number | null | undefined) {
  const sub = useSessionSub()
  return useQuery({
    queryKey: profileKeys.photo(sub, photoId ?? 0),
    enabled: !!sub && !!photoId,
    retry: false,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    queryFn: ({ signal }) => profileService.fetchPhoto(photoId as number, signal),
  })
}

/** 프로필이 바뀐 뒤: 내 계정을 바로 맞추고, 프로필이 보이는 반 화면·사진·달력은 다시 읽게 함 */
function useAfterProfileChange() {
  const queryClient = useQueryClient()
  return (profile: ProfileImage) => {
    queryClient.setQueryData<MyAccount | undefined>(profileKeys.account, (prev) => (prev ? { ...prev, profile } : prev))
    void queryClient.invalidateQueries({ queryKey: profileKeys.account })
    void queryClient.invalidateQueries({ queryKey: ['challengeBoard'] })
    void queryClient.invalidateQueries({ queryKey: ['challengePhotos'] })
    void queryClient.invalidateQueries({ queryKey: ['challengeCalendar'] })
  }
}

/** P35 기본 그림 고르기 (null = 닉네임 첫 글자) */
export function useChooseAvatar() {
  const after = useAfterProfileChange()
  return useMutation({ mutationFn: (avatarKey: string | null) => profileService.chooseAvatar(avatarKey), onSuccess: after })
}

/** P36 사진 올리기: 가운데 정사각으로 자르고 512px 안으로 줄인 뒤 보냄 */
export function useUploadProfilePhoto() {
  const after = useAfterProfileChange()
  return useMutation({
    mutationFn: async (file: Blob) => profileService.uploadPhoto(await prepareProfilePhoto(file)),
    onSuccess: after,
  })
}

/** P37 사진 지우기 (골라 둔 그림 또는 첫 글자로 돌아감) */
export function useDeleteProfilePhoto() {
  const after = useAfterProfileChange()
  return useMutation({ mutationFn: () => profileService.deletePhoto(), onSuccess: after })
}
