/**
 * 동그란 프로필 그림 (G-2). 보이는 차례: 올린 사진(P38) → 고른 기본 그림 → 닉네임 첫 글자
 * - 사진을 아직 못 받았거나 못 받으면 그 아래 차례 그림을 보임 (빈 동그라미 · 깨진 그림 없음)
 * - 꾸밈이라 화면 읽기는 건너뜀 (이름은 옆 글자가 읽어 줌)
 */
import { useState } from 'react'
import { useProfilePhotoBlob } from '@/hooks/useProfile'
import type { PrepSchema } from '@/types/api'
import { PhotoImage } from '@/components/photo/PhotoImage'
import { profileAvatarOf } from './profileImages'
import './profileAvatar.css'

type ProfileImage = PrepSchema<'ProfileImage'>

function firstChar(s: string): string {
  return Array.from(s.trim())[0] ?? ''
}

interface ProfileAvatarProps {
  profile: ProfileImage | null | undefined
  nickname: string | null | undefined
  /** 한 변 px */
  size: number
  className?: string
}

export function ProfileAvatar({ profile, nickname, size, className }: ProfileAvatarProps) {
  const photo = useProfilePhotoBlob(profile?.photoId)
  const avatar = profileAvatarOf(profile?.avatarKey)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const avatarSrc = avatar && failedSrc !== avatar.src ? avatar.src : null
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.45)) }
  return (
    <span className={`profile-avatar${className ? ` ${className}` : ''}`} style={style} aria-hidden="true" data-avatar={photo.data ? 'photo' : avatarSrc ? 'avatar' : 'initial'}>
      {photo.data ? (
        <PhotoImage blob={photo.data} alt="" className="profile-avatar__img" width={size} height={size} />
      ) : avatarSrc ? (
        <img className="profile-avatar__img" src={avatarSrc} alt="" width={size} height={size} decoding="async" onError={() => setFailedSrc(avatarSrc)} />
      ) : (
        <span className="profile-avatar__initial">{firstChar(nickname ?? '') || '·'}</span>
      )}
    </span>
  )
}
