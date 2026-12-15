/**
 * 10 "방금 먹은 통" 사진 줄 (선택, UFR-PREP-185, uiux 4-10 상태 A-2 · G)
 * - 사진 없음: "n번째 통 먹음 · 사진은 안 남겨도 돼요" + "사진 남기기 (선택)"
 * - 사진 있음: 48px 사진(누르면 크게) + "n번째 통 사진을 남겼어요 · 기기 안에만 둬요" + "사진 빼기"
 * - 먹음 체크 자체는 이 줄과 상관없이 이미 끝남
 */
import { useRef, useState } from 'react'
import { Icon } from '@/components/common/Icon'
import { menuNameOf } from '@/domain/plan/status'
import type { SnapshotContainer } from '@/domain/plan/types'
import type { PhotoRecord } from '@/services/device/photoTypes'
import { formatDate } from '@/utils/kstDate'
import { photoAltText, photoCaption } from '@/domain/photo/photoText'
import { PhotoImage } from './PhotoImage'
import { PhotoViewer } from './PhotoViewer'
import './photo.css'

interface JustEatenRowProps {
  container: SnapshotContainer
  photo: PhotoRecord | undefined
  onAdd: () => Promise<boolean>
  onRemove: () => Promise<void>
}

export function JustEatenRow({ container, photo, onAdd, onRemove }: JustEatenRowProps) {
  const name = `${container.containerId}번째 통`
  const [viewing, setViewing] = useState(false)
  const addRef = useRef<HTMLButtonElement>(null)
  const removeRef = useRef<HTMLButtonElement>(null)
  const dateText = container.checkedDate ? formatDate(container.checkedDate, { weekday: false }) : null
  const alt = photoAltText(container.containerId, menuNameOf(container.menu), dateText)

  return (
    <div className="photo-row">
      {photo ? (
        <>
          <button type="button" className="photo-thumb-btn" aria-label={`${name} 사진 크게 보기`} onClick={() => setViewing(true)}>
            <PhotoImage blob={photo.blob} alt="" className="photo-thumb" width={48} height={48} />
          </button>
          <p className="photo-row__text">
            <b>{name}</b> 사진을 남겼어요
            <small>지금은 기기 안에만 둬요</small>
          </p>
          <div className="photo-row__actions">
            <button
              ref={removeRef}
              type="button"
              className="btn btn-text"
              aria-label={`${name} 사진 빼기`}
              onClick={() => void onRemove().then(() => addRef.current?.focus())}
            >
              사진 빼기
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="photo-row__text">
            <b>{name}</b> 먹음
            <small>사진은 안 남겨도 돼요</small>
          </p>
          <div className="photo-row__actions">
            <button
              ref={addRef}
              type="button"
              className="photo-btn"
              aria-label={`${name} 사진 남기기, 선택`}
              onClick={() => void onAdd().then((ok) => ok && removeRef.current?.focus())}
            >
              <Icon name="camera" />
              사진 남기기 (선택)
            </button>
          </div>
        </>
      )}
      <PhotoViewer
        photo={viewing && photo ? photo : null}
        alt={alt}
        caption={photoCaption(container.containerId, menuNameOf(container.menu), dateText)}
        onClose={() => setViewing(false)}
      />
    </div>
  )
}
