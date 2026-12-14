/**
 * 13 통 아래 창의 사진 칸 (먹음 통만, uiux 4-13 · 5-3)
 * - 사진 있음: 큰 사진(누르면 화면 가득) + "사진 바꾸기" · "사진 빼기"
 * - 사진 없음: "사진은 안 남겨도 돼요." + "사진 남기기 (선택)"
 */
import { useRef, useState } from 'react'
import { Icon } from '@/components/common/Icon'
import type { PhotoRecord } from '@/services/device/photoTypes'
import { PhotoImage } from './PhotoImage'
import { PhotoViewer } from './PhotoViewer'
import './photo.css'

interface PhotoPartProps {
  name: string
  photo: PhotoRecord | undefined
  alt: string
  caption: string
  onAdd: () => Promise<boolean>
  onRemove: () => Promise<void>
}

export function PhotoPart({ name, photo, alt, caption, onAdd, onRemove }: PhotoPartProps) {
  const [viewing, setViewing] = useState(false)
  const addRef = useRef<HTMLButtonElement>(null)
  return (
    <div className="photo-part">
      {photo ? (
        <>
          <button type="button" className="photo-big-btn" aria-label={`${name} 사진 크게 보기`} onClick={() => setViewing(true)}>
            <PhotoImage blob={photo.blob} alt={alt} className="photo-big" />
          </button>
          <div className="photo-row__actions">
            <button ref={addRef} type="button" className="photo-btn" aria-label={`${name} 사진 바꾸기`} onClick={() => void onAdd()}>
              <Icon name="camera" />
              사진 바꾸기
            </button>
            <button type="button" className="btn btn-text" aria-label={`${name} 사진 빼기`} onClick={() => void onRemove().then(() => addRef.current?.focus())}>
              사진 빼기
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="t-body2 t-sub">사진은 안 남겨도 돼요.</p>
          <div className="photo-row__actions">
            <button ref={addRef} type="button" className="photo-btn" aria-label={`${name} 사진 남기기, 선택`} onClick={() => void onAdd()}>
              <Icon name="camera" />
              사진 남기기 (선택)
            </button>
          </div>
        </>
      )}
      <PhotoViewer photo={viewing && photo ? photo : null} alt={alt} caption={caption} onClose={() => setViewing(false)} />
    </div>
  )
}
