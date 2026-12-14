/**
 * 먹음 사진 크기 줄이기 (HL 6.1.3 3번 "IndexedDB에 Blob으로 크기 줄여 저장")
 * - 긴 쪽을 PHOTO_MAX_EDGE_PX 안으로 줄이고 JPEG로 다시 그림 → 찍은 곳·기기 정보(EXIF)가 떨어짐 (uiux 4-10)
 * - 그리기·굽기(codec)는 바꿔 끼울 수 있게 둠 (시험은 가짜 codec, 브라우저는 createImageBitmap + canvas)
 */

/** 긴 쪽 최대 픽셀 (가정 값: 화면 가득 보기에 충분하고 한 장 약 100KB 안팎) */
export const PHOTO_MAX_EDGE_PX = 720
/** JPEG 품질 (프로토타입 0.8 그대로) */
export const PHOTO_JPEG_QUALITY = 0.8
export const PHOTO_MIME = 'image/jpeg'

export class PhotoError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PhotoError'
  }
}

export const PHOTO_MESSAGES = {
  notImage: '사진 파일만 넣을 수 있어요',
  cannotOpen: '사진을 열지 못했어요',
  cannotSave: '사진을 저장하지 못했어요',
} as const

/** 긴 쪽이 max 안에 들도록 같은 비율로 줄인 크기 (키우지 않음, 1px 아래로 내려가지 않음) */
export function fitWithin(width: number, height: number, max: number = PHOTO_MAX_EDGE_PX): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 }
  const k = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) }
}

export interface DecodedImage {
  width: number
  height: number
  source: CanvasImageSource
  close?: () => void
}

export interface PhotoCodec {
  decode: (file: Blob) => Promise<DecodedImage>
  encode: (image: DecodedImage, size: { width: number; height: number }, mime: string, quality: number) => Promise<Blob>
}

export const browserPhotoCodec: PhotoCodec = {
  async decode(file) {
    // 휴대폰 사진의 돌림 정보는 그릴 때 반영함 (from-image)
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => bitmap.close() }
  },
  async encode(image, size, mime, quality) {
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(size.width, size.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new PhotoError(PHOTO_MESSAGES.cannotOpen)
      ctx.drawImage(image.source, 0, 0, size.width, size.height)
      return canvas.convertToBlob({ type: mime, quality })
    }
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new PhotoError(PHOTO_MESSAGES.cannotOpen)
    ctx.drawImage(image.source, 0, 0, size.width, size.height)
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new PhotoError(PHOTO_MESSAGES.cannotOpen))), mime, quality),
    )
  },
}

export interface ShrunkPhoto {
  blob: Blob
  width: number
  height: number
}

/** 고른 파일 → 줄인 JPEG. 사진이 아니거나 못 열면 PhotoError (먹음 기록은 그대로) */
export async function shrinkPhoto(file: Blob, codec: PhotoCodec = browserPhotoCodec): Promise<ShrunkPhoto> {
  if (!file.type.startsWith('image/')) throw new PhotoError(PHOTO_MESSAGES.notImage)
  let decoded: DecodedImage
  try {
    decoded = await codec.decode(file)
  } catch {
    throw new PhotoError(PHOTO_MESSAGES.cannotOpen)
  }
  try {
    const size = fitWithin(decoded.width, decoded.height)
    const blob = await codec.encode(decoded, size, PHOTO_MIME, PHOTO_JPEG_QUALITY)
    return { blob, ...size }
  } catch (e) {
    throw e instanceof PhotoError ? e : new PhotoError(PHOTO_MESSAGES.cannotOpen)
  } finally {
    decoded.close?.()
  }
}
