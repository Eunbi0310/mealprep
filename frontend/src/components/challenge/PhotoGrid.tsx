/**
 * 27 사진 모음 (결정 C-3 · C-7: 같은 챌린지 참여자의 먹음 사진, 최근 것 먼저)
 * - 사진은 Authorization이 필요해 fetch로 받아 그림 (P34). 한 장을 못 받아도 다른 사진은 그대로, 그 칸만 "사진을 못 불러왔어요"
 * - 누르면 크게 보기 (기존 PhotoViewer)
 */
import { useState } from 'react'
import { ProfileAvatar } from '@/components/common/ProfileAvatar'
import { PhotoImage } from '@/components/photo/PhotoImage'
import { PhotoViewer } from '@/components/photo/PhotoViewer'
import type { ChallengePhoto } from '@/domain/challenge/types'
import { useChallengePhotoBlob } from '@/hooks/useChallenge'
import '@/components/challenge/challengeCalendar.css'
import { formatDate, kstDateOf } from '@/utils/kstDate'

interface PhotoGridProps {
  challengeId: number
  photos: readonly ChallengePhoto[]
  hasMore: boolean
  loadingMore: boolean
  onMore: () => void
}

function altOf(p: ChallengePhoto): string {
  const who = p.isMe ? '내가 남긴 사진' : `${p.nickname}님이 남긴 사진`
  return [`${p.mealDayOrder}번째 통`, p.menuName, who, formatDate(kstDateOf(p.uploadedAt), { weekday: false })].filter(Boolean).join(', ')
}

function captionOf(p: ChallengePhoto): string {
  return [p.nickname, `${p.mealDayOrder}번째 통`, p.menuName].filter(Boolean).join(' · ')
}

export function PhotoGrid({ challengeId, photos, hasMore, loadingMore, onMore }: PhotoGridProps) {
  const [viewing, setViewing] = useState<{ photo: ChallengePhoto; blob: Blob } | null>(null)

  if (photos.length === 0) {
    return <p className="t-body1 t-sub">아직 올라온 사진이 없어요. 먹음을 남기면 여기에 모여요.</p>
  }
  return (
    <>
      <ul className="photo-grid" aria-label="반 사진 모음">
        {photos.map((p) => (
          <li key={p.photoId}>
            <PhotoCell challengeId={challengeId} photo={p} onOpen={(blob) => setViewing({ photo: p, blob })} />
          </li>
        ))}
      </ul>
      {hasMore && (
        <button type="button" className="btn btn-secondary photo-grid__more" onClick={onMore} disabled={loadingMore}>
          {loadingMore ? '불러오는 중이에요' : '사진 더 보기'}
        </button>
      )}
      <PhotoViewer
        photo={viewing}
        alt={viewing ? altOf(viewing.photo) : ''}
        caption={viewing ? captionOf(viewing.photo) : ''}
        onClose={() => setViewing(null)}
      />
    </>
  )
}

function PhotoCell({ challengeId, photo, onOpen }: { challengeId: number; photo: ChallengePhoto; onOpen: (blob: Blob) => void }) {
  const query = useChallengePhotoBlob(challengeId, photo.photoId)
  if (query.data) {
    const blob = query.data
    return (
      <button type="button" className="photo-cell" aria-label={`${altOf(photo)}, 크게 보기`} onClick={() => onOpen(blob)}>
        <PhotoImage blob={blob} alt="" className="photo-cell__img" width={120} height={120} />
        <ProfileAvatar className="photo-cell__who" profile={photo.profile} nickname={photo.nickname} size={22} />
        <span className="photo-cell__name" aria-hidden="true">
          {photo.nickname}
        </span>
      </button>
    )
  }
  return (
    <div className="photo-cell is-empty" role={query.isError ? 'img' : undefined} aria-label={query.isError ? `${photo.nickname}님의 사진을 못 불러왔어요` : undefined} aria-busy={query.isPending || undefined}>
      <span className="photo-cell__name">{query.isError ? '못 불러왔어요' : photo.nickname}</span>
    </div>
  )
}
