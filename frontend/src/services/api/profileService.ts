/**
 * 프로필 API (G-2: P35 ~ P38, dev-plan 15-11)
 * - 그림 고르기·지우기는 공통 apiRequest, 사진 올리기(multipart)·받기(그림 파일)는 챌린지 사진과 같은 규칙(rawRequest)
 * - 체험판이 P35·P36을 부르면 403 MEMBER_ACCOUNT_REQUIRED (화면은 부르기 전에 가입 안내로 막음)
 */
import { PROFILE_UPLOAD_TIMEOUT_MS } from '@/config/profile'
import type { PrepJson } from '@/types/api'
import { API_TIMEOUT_MS } from './config'
import { apiRequest } from './client'
import { rawRequest } from './challengeService'

export const profileService = {
  /** P35 기본 그림 고르기 (null = 첫 글자로 돌아감) */
  chooseAvatar: (avatarKey: string | null) =>
    apiRequest<PrepJson<'chooseProfileAvatar'>>('prep', '/api/prep/members/me/profile-avatar', { method: 'PUT', body: { avatarKey } }),

  /** P36 사진 올리기·바꾸기 (JPEG, 화면이 줄여 보냄) */
  uploadPhoto: async (photo: Blob): Promise<PrepJson<'uploadProfilePhoto'>> => {
    const form = new FormData()
    form.append('photo', photo, 'profile.jpg')
    const response = await rawRequest('/api/prep/members/me/profile-photo', {
      method: 'PUT',
      body: form,
      accept: 'application/json',
      timeoutMs: PROFILE_UPLOAD_TIMEOUT_MS,
    })
    return (await response.json()) as PrepJson<'uploadProfilePhoto'>
  },

  /** P37 사진 지우기 */
  deletePhoto: () => apiRequest<PrepJson<'deleteProfilePhoto'>>('prep', '/api/prep/members/me/profile-photo', { method: 'DELETE' }),

  /** P38 사진 한 장 (Authorization이 필요해 fetch로 받아 그림 파일로) */
  fetchPhoto: async (photoId: number, signal?: AbortSignal): Promise<Blob> => {
    const response = await rawRequest(`/api/prep/profile-photos/${photoId}`, {
      method: 'GET',
      accept: 'image/jpeg',
      timeoutMs: API_TIMEOUT_MS,
      signal,
    })
    return response.blob()
  },
}
