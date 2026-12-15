/**
 * 프로필 기본 그림 8개 (G-2). 열쇠는 `p-` 앞머리, 한 번 내보낸 열쇠는 지우거나 뜻을 바꾸지 않음 (dev-plan 15-11)
 * - 사람 얼굴 5개(머리 모양·모자만 다름)와 음식 3개. 이름은 성별·나이를 적지 않고 "그림 n"으로만 부름
 * - 화면이 모르는 열쇠 · null은 닉네임 첫 글자로 (D-83)
 */
import face1 from '@/assets/images/profile/p-face1.svg'
import face2 from '@/assets/images/profile/p-face2.svg'
import face3 from '@/assets/images/profile/p-face3.svg'
import face4 from '@/assets/images/profile/p-face4.svg'
import face5 from '@/assets/images/profile/p-face5.svg'
import egg from '@/assets/images/profile/p-egg.svg'
import lunchbox from '@/assets/images/profile/p-lunchbox.svg'
import rice from '@/assets/images/profile/p-rice.svg'

export interface ProfileAvatarDef {
  key: string
  /** 고르기 단추의 화면 읽기 이름 */
  label: string
  src: string
}

export const PROFILE_AVATARS: readonly ProfileAvatarDef[] = [
  { key: 'p-face1', label: '그림 1', src: face1 },
  { key: 'p-face2', label: '그림 2', src: face2 },
  { key: 'p-face3', label: '그림 3', src: face3 },
  { key: 'p-face4', label: '그림 4', src: face4 },
  { key: 'p-face5', label: '그림 5', src: face5 },
  { key: 'p-rice', label: '그림 6', src: rice },
  { key: 'p-lunchbox', label: '그림 7', src: lunchbox },
  { key: 'p-egg', label: '그림 8', src: egg },
]

const BY_KEY: ReadonlyMap<string, ProfileAvatarDef> = new Map(PROFILE_AVATARS.map((a) => [a.key, a]))

/** 열쇠로 기본 그림 찾기. 모르는 열쇠 · null · 빈 값은 undefined (첫 글자로 그림) */
export function profileAvatarOf(key: string | null | undefined): ProfileAvatarDef | undefined {
  return key ? BY_KEY.get(key) : undefined
}
