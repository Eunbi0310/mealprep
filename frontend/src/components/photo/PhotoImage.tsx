/**
 * 기기에 둔 사진 Blob 그리기 (볼 때만 주소를 만들고 사라질 때 돌려줌)
 * - 대체 글은 꾸밈이 아니라 내용: "4번째 통, 제육볶음, 내가 남긴 사진, 12월 12일" (uiux 7-1). 음식 상태를 말하지 않음
 */
import { useEffect, useRef } from 'react'

interface PhotoImageProps {
  blob: Blob
  alt: string
  className?: string
  width?: number
  height?: number
}

export function PhotoImage({ blob, alt, className, width, height }: PhotoImageProps) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const img = ref.current
    if (!img) return
    const url = URL.createObjectURL(blob)
    img.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return <img ref={ref} className={className} alt={alt} width={width} height={height} decoding="async" />
}
