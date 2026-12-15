/**
 * 21 내 정보 프로필 아래 창 (G-2): 사진 올리기(가운데 맞춤으로 잘라 512px) · 기본 그림 고르기 · 사진 지우기
 * - 체험판은 바꿀 수 없어 가입 안내만 (서버도 403 MEMBER_ACCOUNT_REQUIRED)
 * - 기본 그림을 고르면 올린 사진은 지워짐 (서버 규칙, 안내 한 줄). 사진을 지우면 골라 둔 그림 또는 첫 글자로 돌아감
 * - 바꾸면 반 화면·사진·달력에도 보임 (같은 반 참여자에게 보인다는 안내 한 줄)
 */
import { useId, useState } from 'react'
import { Link } from 'react-router'
import { useFeedback } from '@/components/common/feedbackContext'
import { ProfileAvatar } from '@/components/common/ProfileAvatar'
import { PROFILE_AVATARS } from '@/components/common/profileImages'
import { Sheet } from '@/components/common/Sheet'
import { useChooseAvatar, useDeleteProfilePhoto, useUploadProfilePhoto, type MyAccount } from '@/hooks/useProfile'
import { PATHS } from '@/router/screens'
import { CLIENT_ERROR_MESSAGES } from '@/services/api/errors'
import { pickImageFile } from '@/services/device/pickFile'
import './profileSheet.css'

interface ProfileSheetProps {
  open: boolean
  onClose: () => void
  account: MyAccount | null
  trial: boolean
}

function messageOf(e: unknown): string {
  const m = (e as { message?: unknown } | null)?.message
  return typeof m === 'string' && m ? m : CLIENT_ERROR_MESSAGES.UNKNOWN_ERROR
}

export function ProfileSheet({ open, onClose, account, trial }: ProfileSheetProps) {
  const titleId = useId()
  const { toast, announce } = useFeedback()
  const choose = useChooseAvatar()
  const upload = useUploadProfilePhoto()
  const remove = useDeleteProfilePhoto()
  const [error, setError] = useState<string | null>(null)
  const busy = choose.isPending || upload.isPending || remove.isPending
  const profile = account?.profile ?? null
  const hasPhoto = !!profile?.photoId
  const picked = hasPhoto ? null : (profile?.avatarKey ?? null)

  const done = (message: string) => {
    setError(null)
    toast(message)
    announce(message)
  }
  const fail = (e: unknown) => setError(messageOf(e))

  const onUpload = async () => {
    if (busy) return
    const file = await pickImageFile()
    if (!file) return
    setError(null)
    upload.mutate(file, { onSuccess: () => done('프로필 사진을 바꿨어요'), onError: fail })
  }
  const onChoose = (key: string | null) => {
    if (busy) return
    setError(null)
    choose.mutate(key, { onSuccess: () => done(key ? '프로필 그림을 골랐어요' : '닉네임 첫 글자로 바꿨어요'), onError: fail })
  }
  const onRemove = () => {
    if (busy) return
    setError(null)
    remove.mutate(undefined, { onSuccess: () => done('프로필 사진을 지웠어요'), onError: fail })
  }

  return (
    <Sheet open={open} onDismiss={() => !busy && onClose()} labelledBy={titleId} className="profile-sheet">
      <h2 className="sheet__title" id={titleId}>
        프로필 그림
      </h2>
      <div className="profile-sheet__now" aria-busy={busy || undefined}>
        <ProfileAvatar profile={profile} nickname={account?.nickname} size={96} />
      </div>
      {trial ? (
        <div className="stack-s">
          <p className="t-body1">체험판은 프로필 그림을 바꿀 수 없어요. 회원이 되면 사진을 올리거나 그림을 고를 수 있어요.</p>
          <Link className="btn btn-primary" to={PATHS.signup} state={{ navDir: 'forward' }}>
            회원으로 바꾸기
          </Link>
          <Link className="btn btn-text is-wide" to={PATHS.login} state={{ navDir: 'forward' }}>
            이미 계정이 있어요 · 로그인
          </Link>
        </div>
      ) : (
        <>
          <div className="profile-sheet__photo">
            <button type="button" className="btn btn-secondary" onClick={() => void onUpload()} aria-disabled={busy || undefined}>
              {upload.isPending ? '올리는 중이에요' : hasPhoto ? '사진 바꾸기' : '사진 올리기'}
            </button>
            {hasPhoto && (
              <button type="button" className="btn btn-text is-sub" onClick={onRemove} aria-disabled={busy || undefined}>
                {remove.isPending ? '지우는 중이에요' : '사진 지우기'}
              </button>
            )}
          </div>
          <h3 className="t-h3 profile-sheet__sub">기본 그림 고르기</h3>
          <div className="profile-sheet__grid" role="group" aria-label="기본 그림">
            <button type="button" className={`profile-pick${picked === null && !hasPhoto ? ' is-on' : ''}`} aria-pressed={picked === null && !hasPhoto} aria-label="닉네임 첫 글자" onClick={() => onChoose(null)}>
              <ProfileAvatar profile={null} nickname={account?.nickname} size={52} />
            </button>
            {PROFILE_AVATARS.map((a) => (
              <button type="button" className={`profile-pick${picked === a.key ? ' is-on' : ''}`} key={a.key} aria-pressed={picked === a.key} aria-label={a.label} onClick={() => onChoose(a.key)}>
                <ProfileAvatar profile={{ avatarKey: a.key, photoId: null }} nickname={account?.nickname} size={52} />
              </button>
            ))}
          </div>
          <p className="t-body2 t-sub">{hasPhoto ? '그림을 고르면 올린 사진은 지워져요. ' : ''}프로필은 같은 반 참여자에게 보여요.</p>
        </>
      )}
      <p className="error-text" role="alert">
        {error}
      </p>
      <div className="sheet__actions">
        <button type="button" className="btn btn-text" data-sheet-close disabled={busy}>
          닫기
        </button>
      </div>
    </Sheet>
  )
}
