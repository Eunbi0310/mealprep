/**
 * 프로필 사진 줄이기 (G-2): 고른 사진 → 가운데 정사각으로 자르고 → 긴 쪽 512px 안으로 줄여 JPEG로 다시 그림
 * - 다시 그리면 찍은 곳·기기 정보(EXIF)가 떨어짐. 서버가 다시 한 번 검사·다시 저장함
 * - 512KB(서버 상한)를 넘으면 JPEG 품질을 낮춰 다시 굽고, 끝까지 넘으면 PhotoError
 * - 그리기는 바꿔 끼울 수 있게 둠 (시험은 가짜 codec · cropper, 브라우저는 canvas)
 */
import { PROFILE_PHOTO } from '@/config/profile'
import {
  browserPhotoCodec,
  fitWithin,
  PHOTO_MESSAGES,
  PHOTO_MIME,
  PhotoError,
  type DecodedImage,
  type PhotoCodec,
} from './photoResize'

/** 가운데 맞춤으로 자를 정사각 (한 변 = 짧은 쪽) */
export function centerSquare(width: number, height: number): { x: number; y: number; side: number } {
  const side = Math.max(1, Math.min(width, height))
  return { x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), side }
}

export type SquareCropper = (image: DecodedImage, rect: { x: number; y: number; side: number }) => DecodedImage

export const browserSquareCropper: SquareCropper = (image, rect) => {
  const canvas = document.createElement('canvas')
  canvas.width = rect.side
  canvas.height = rect.side
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new PhotoError(PHOTO_MESSAGES.cannotOpen)
  ctx.drawImage(image.source, rect.x, rect.y, rect.side, rect.side, 0, 0, rect.side, rect.side)
  return { width: rect.side, height: rect.side, source: canvas }
}

export interface ProfilePhotoDeps {
  codec?: PhotoCodec
  cropper?: SquareCropper
}

export const PROFILE_PHOTO_MESSAGES = {
  tooBig: '사진이 너무 커요. 다른 사진을 골라 주세요',
} as const

export async function prepareProfilePhoto(file: Blob, deps: ProfilePhotoDeps = {}): Promise<Blob> {
  const codec = deps.codec ?? browserPhotoCodec
  const cropper = deps.cropper ?? browserSquareCropper
  if (!file.type.startsWith('image/')) throw new PhotoError(PHOTO_MESSAGES.notImage)
  let decoded: DecodedImage
  try {
    decoded = await codec.decode(file)
  } catch {
    throw new PhotoError(PHOTO_MESSAGES.cannotOpen)
  }
  try {
    const square = cropper(decoded, centerSquare(decoded.width, decoded.height))
    const size = fitWithin(square.width, square.height, PROFILE_PHOTO.maxEdgePx)
    for (const quality of PROFILE_PHOTO.qualities) {
      const blob = await codec.encode(square, size, PHOTO_MIME, quality)
      if (blob.size <= PROFILE_PHOTO.maxBytes) return blob
    }
    throw new PhotoError(PROFILE_PHOTO_MESSAGES.tooBig)
  } catch (e) {
    throw e instanceof PhotoError ? e : new PhotoError(PHOTO_MESSAGES.cannotOpen)
  } finally {
    decoded.close?.()
  }
}
