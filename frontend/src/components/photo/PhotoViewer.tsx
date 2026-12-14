/**
 * 사진 크게 보기 (uiux 5-4: 화면 가득, #2A2A2A 바탕, 왼쪽 위 "닫기" 44px, 아래 "n번째 통 · 메뉴 · 날짜" 흰 글자)
 * - showModal이라 뒤 화면은 누를 수 없음. Esc로도 닫힘, 닫히면 초점은 연 자리로 돌아감 (브라우저 기본)
 */
import { useEffect, useRef } from 'react'
import type { PhotoRecord } from '@/services/device/photoTypes'
import { PhotoImage } from './PhotoImage'
import './photo.css'

interface PhotoViewerProps {
  photo: PhotoRecord | null
  alt: string
  caption: string
  onClose: () => void
}

export function PhotoViewer({ photo, alt, caption, onClose }: PhotoViewerProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (photo && !d.open && typeof d.showModal === 'function') d.showModal()
    if (!photo && d.open) d.close()
  }, [photo])

  return (
    <dialog ref={ref} className="photo-viewer" aria-label={caption} onClose={() => closeRef.current()}>
      <button type="button" className="photo-viewer__close" onClick={() => ref.current?.close()}>
        닫기
      </button>
      {photo && <PhotoImage blob={photo.blob} alt={alt} className="photo-viewer__img" />}
      <p className="photo-viewer__caption">{caption}</p>
    </dialog>
  )
}
