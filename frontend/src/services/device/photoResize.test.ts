import { describe, expect, it } from 'vitest'
import { fitWithin, PHOTO_JPEG_QUALITY, PHOTO_MAX_EDGE_PX, PHOTO_MESSAGES, PhotoError, shrinkPhoto, type PhotoCodec } from './photoResize'

function fakeCodec(width: number, height: number, calls: unknown[] = []): PhotoCodec {
  return {
    decode: async () => ({ width, height, source: {} as CanvasImageSource }),
    encode: async (_img, size, mime, quality) => {
      calls.push({ size, mime, quality })
      return new Blob([new Uint8Array(size.width)], { type: mime })
    },
  }
}

describe('먹음 사진 크기 줄이기', () => {
  it('긴 쪽을 최대 길이 안으로, 비율 그대로', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: PHOTO_MAX_EDGE_PX, height: 540 })
    expect(fitWithin(3024, 4032)).toEqual({ width: 540, height: PHOTO_MAX_EDGE_PX })
  })
  it('작은 사진은 키우지 않음, 0은 1px', () => {
    expect(fitWithin(300, 200)).toEqual({ width: 300, height: 200 })
    expect(fitWithin(0, 100)).toEqual({ width: 1, height: 1 })
    expect(fitWithin(10000, 1)).toEqual({ width: PHOTO_MAX_EDGE_PX, height: 1 })
  })
  it('JPEG로 다시 그려 저장 (찍은 곳 정보가 떨어짐)', async () => {
    const calls: unknown[] = []
    const out = await shrinkPhoto(new Blob(['x'], { type: 'image/heic' }), fakeCodec(4000, 3000, calls))
    expect(out).toMatchObject({ width: 720, height: 540 })
    expect(out.blob.type).toBe('image/jpeg')
    expect(calls).toEqual([{ size: { width: 720, height: 540 }, mime: 'image/jpeg', quality: PHOTO_JPEG_QUALITY }])
  })
  it('사진이 아닌 파일 · 열 수 없는 사진은 알림 문구', async () => {
    await expect(shrinkPhoto(new Blob(['x'], { type: 'application/pdf' }), fakeCodec(1, 1))).rejects.toThrow(PHOTO_MESSAGES.notImage)
    const broken: PhotoCodec = { ...fakeCodec(1, 1), decode: async () => Promise.reject(new Error('bad')) }
    await expect(shrinkPhoto(new Blob(['x'], { type: 'image/jpeg' }), broken)).rejects.toBeInstanceOf(PhotoError)
  })
})
