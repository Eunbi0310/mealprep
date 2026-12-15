/**
 * 13 통 아래 창의 사진 칸, 챌린지에 연결된 판의 먹음 통용 (H-1)
 * - 이 기기에 사진이 있으면 그 사진, 없고 반 사진 번호만 있으면(다른 기기) 서버 사진(P34)을 보여 줌
 * - "사진 바꾸기": 같은 통에 다시 올리면 서버 사진이 교체됨(P32). 기기 사진도 같이 바뀜. 먹은 날짜는 그대로
 * - "사진 빼기"는 두지 않음 (반 사진을 지우는 길이 없음. 먹음을 되돌리면 반 사진 모음에서 빠짐)
 * - 사진이 아직 없으면 "반에 사진 올리기"
 */
import { useState } from 'react'
import { Icon } from '@/components/common/Icon'
import { PhotoImage } from '@/components/photo/PhotoImage'
import { PhotoViewer } from '@/components/photo/PhotoViewer'
import type { PhotoRecord } from '@/services/device/photoTypes'
import { useChallengePhotoBlob } from '@/hooks/useChallenge'
import '@/components/photo/photo.css'

interface ClassPhotoPartProps {
  name: string
  challengeId: number | null
  /** 반에 올라가 있는 사진 번호 (없으면 null) */
  challengePhotoId: number | null | undefined
  devicePhoto: PhotoRecord | undefined
  alt: string
  caption: string
  onChange: () => void
}

export function ClassPhotoPart({ name, challengeId, challengePhotoId, devicePhoto, alt, caption, onChange }: ClassPhotoPartProps) {
  const [viewing, setViewing] = useState(false)
  const serverId = !devicePhoto && challengeId !== null && typeof challengePhotoId === 'number' ? challengePhotoId : null
  const hasPhoto = !!devicePhoto || serverId !== null
  return (
    <div className="photo-part" data-testid="class-photo-part">
      {devicePhoto ? (
        <button type="button" className="photo-big-btn" aria-label={`${name} 사진 크게 보기`} onClick={() => setViewing(true)}>
          <PhotoImage blob={devicePhoto.blob} alt={alt} className="photo-big" />
        </button>
      ) : serverId !== null ? (
        <ServerPhoto challengeId={challengeId as number} photoId={serverId} name={name} alt={alt} caption={caption} />
      ) : (
        <p className="t-body2 t-sub">아직 반에 올린 사진이 없어요. 안 올려도 먹음은 반에 셈해져요.</p>
      )}
      <div className="photo-row__actions">
        <button type="button" className="photo-btn" aria-label={hasPhoto ? `${name} 사진 바꾸기` : `${name} 반에 사진 올리기`} onClick={onChange}>
          <Icon name="camera" />
          {hasPhoto ? '사진 바꾸기' : '반에 사진 올리기'}
        </button>
      </div>
      <PhotoViewer photo={viewing && devicePhoto ? devicePhoto : null} alt={alt} caption={caption} onClose={() => setViewing(false)} />
    </div>
  )
}

/** 다른 기기에서 올린 사진: 서버에서 받아 그림 */
function ServerPhoto({ challengeId, photoId, name, alt, caption }: { challengeId: number; photoId: number; name: string; alt: string; caption: string }) {
  const blob = useChallengePhotoBlob(challengeId, photoId)
  const [viewing, setViewing] = useState(false)
  if (blob.isError) return <p className="t-body2 t-sub">사진을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
  if (!blob.data) return <div className="skeleton photo-big" aria-busy="true" role="status" aria-label={`${name} 사진을 불러오는 중이에요`} />
  return (
    <>
      <button type="button" className="photo-big-btn" aria-label={`${name} 사진 크게 보기`} onClick={() => setViewing(true)}>
        <PhotoImage blob={blob.data} alt={alt} className="photo-big" />
      </button>
      <PhotoViewer photo={viewing ? { blob: blob.data } : null} alt={alt} caption={caption} onClose={() => setViewing(false)} />
    </>
  )
}
